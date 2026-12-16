using MediSlot.Api.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("MediSlot")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__MediSlot.");
builder.Services.AddDbContext<MediSlotDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddScoped<SeedImporter>();
var app = builder.Build();
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<MediSlotDbContext>();
    await db.Database.MigrateAsync();
    var dataPath = builder.Configuration["DataPath"] ?? Path.Combine(app.Environment.ContentRootPath, "../../data");
    await scope.ServiceProvider.GetRequiredService<SeedImporter>().ImportAsync(Path.GetFullPath(dataPath));
}
app.MapGet("/health", async (MediSlotDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(503));
app.Run();

public partial class Program { }
