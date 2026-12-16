using MediSlot.Api.Data;
using MediSlot.Api.Api;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("MediSlot")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__MediSlot.");
builder.Services.AddDbContext<MediSlotDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddScoped<SeedImporter>();
builder.Services.AddSingleton<DemoClock>();
builder.Services.AddScoped<Views>();
builder.Services.AddSingleton<DemoBarrier>();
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
app.MapAgenda();
app.MapOffers();
app.MapDashboard();
app.MapDemo();
if (Endpoints.ResetAllowed(app.Configuration,app.Environment,app.Services.GetRequiredService<DemoClock>()))
{
    var barrier=app.Services.GetRequiredService<DemoBarrier>();
    app.Use(async (context,next)=>{
        var exclusive=HttpMethods.IsPost(context.Request.Method)&&
            (context.Request.Path.StartsWithSegments("/api/demo/escenarios")||context.Request.Path.StartsWithSegments("/api/demo/reiniciar")||context.Request.Path.StartsWithSegments("/api/demo/reloj"));
        await barrier.Enter(exclusive);
        try { await next(context); } finally { await barrier.Exit(exclusive); }
    });
}
app.Run();

public partial class Program { }
