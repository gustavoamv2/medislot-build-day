using MediSlot.Api.Data;
using MediSlot.Api.Api;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Routing;

var builder = WebApplication.CreateBuilder(args);
var connection = builder.Configuration.GetConnectionString("MediSlot")
    ?? throw new InvalidOperationException("Configure ConnectionStrings__MediSlot.");
builder.Services.AddDbContext<MediSlotDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddScoped<SeedImporter>();
builder.Services.AddSingleton<DemoClock>();
builder.Services.AddScoped<Views>();
builder.Services.AddSingleton<DemoBarrier>();
// Convert binding errors (missing query, invalid date/JSON, wrong media type) into our API error contract.
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest=true);
var app = builder.Build();
app.UseExceptionHandler(errorApp=>errorApp.Run(async context=>{
    var exception=context.Features.Get<IExceptionHandlerFeature>()?.Error;
    if(exception is BadHttpRequestException bad)
    {
        await Endpoints.Error(context,bad.StatusCode,
            bad.StatusCode==415?"CONTENIDO_NO_ADMITIDO":"ENTRADA_INVALIDA",
            bad.StatusCode==415?"Tipo de contenido no admitido.":"Falta un parámetro obligatorio o su formato no es válido.").ExecuteAsync(context);
        return;
    }
    app.Logger.LogError(exception,"Unhandled request error, correlation {CorrelationId}",context.TraceIdentifier);
    await Endpoints.Error(context,500,"ERROR_INTERNO","No fue posible completar la operación.").ExecuteAsync(context);
}));
app.UseStatusCodePages(async status=>{
    var context=status.HttpContext;
    var code=context.Response.StatusCode;
    await Endpoints.Error(context,code,code==404?"RECURSO_NO_ENCONTRADO":"SOLICITUD_INVALIDA",
        code==404?"Recurso no encontrado.":"No fue posible procesar la solicitud.").ExecuteAsync(context);
});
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
