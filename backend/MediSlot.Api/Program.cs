using MediSlot.Api.Data;
using MediSlot.Api.Api;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
var hosted = DemoAuth.Hosted(builder.Configuration);
if(hosted) Console.WriteLine("[MediSlot startup] Hosted process started.");
DemoAuth.ValidateMode(builder.Configuration,builder.Environment);
if(hosted)
{
    var portValue=builder.Configuration["PORT"]??"8080";
    if(!int.TryParse(portValue,out var port)||port is <1 or >65535)
        throw new InvalidOperationException("Invalid hosted PORT configuration.");
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
    Console.WriteLine($"[MediSlot startup] Clinical configuration validated; binding to port {port}.");
}
var connection = hosted
    ? HostedDatabase.ConnectionString(builder.Configuration["DATABASE_URL"])
    : builder.Configuration.GetConnectionString("MediSlot")
      ?? throw new InvalidOperationException("Configure ConnectionStrings__MediSlot.");
if(hosted) Console.WriteLine("[MediSlot startup] Database configuration parsed (credentials omitted).");
builder.Services.AddDbContext<MediSlotDbContext>(options => options.UseNpgsql(connection));
builder.Services.AddScoped<SeedImporter>();
builder.Services.AddSingleton<DemoClock>();
builder.Services.AddScoped<Views>();
// Request URLs may contain patient names and PAC identifiers.
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics",LogLevel.Warning);
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<DemoBarrier>();
builder.Services.AddRateLimiter(options=>{
    options.AddFixedWindowLimiter("demo-login",limit=>{limit.PermitLimit=30;limit.Window=TimeSpan.FromMinutes(1);limit.QueueLimit=0;});
    options.OnRejected=async (context,ct)=>await Endpoints.Error(context.HttpContext,429,"DEMASIADOS_INTENTOS","Espera un minuto antes de intentar nuevamente.").ExecuteAsync(context.HttpContext);
});
// Convert binding errors (missing query, invalid date/JSON, wrong media type) into our API error contract.
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest=true);
var app = builder.Build();
if(hosted)
{
    app.Use(async (context,next)=>{
        context.Response.Headers["X-Robots-Tag"]="noindex, nofollow";
        context.Response.Headers["X-Content-Type-Options"]="nosniff";
        context.Response.Headers["Referrer-Policy"]="no-referrer";
        await next(context);
    });
    app.UseDefaultFiles();
    app.UseStaticFiles();
}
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
    if(hosted) Console.WriteLine("[MediSlot startup] Applying database migrations.");
    await db.Database.MigrateAsync();
    if(hosted) Console.WriteLine("[MediSlot startup] Migrations complete; importing demo data.");
    var dataPath = builder.Configuration["DataPath"] ?? Path.Combine(app.Environment.ContentRootPath, "../../data");
    await scope.ServiceProvider.GetRequiredService<SeedImporter>().ImportAsync(Path.GetFullPath(dataPath));
    if(hosted) Console.WriteLine("[MediSlot startup] Demo data ready; preparing demo users.");
    if(DemoAuth.Clinical(builder.Configuration)) await DemoIdentitySeed.EnsureAsync(db,builder.Configuration);
    if(hosted) Console.WriteLine("[MediSlot startup] Demo users ready.");
    // A saved demo can outlive the simulated clock. Detect inconsistent future states,
    // but never rewrite imported or previously audited clinical history on startup.
    var clock=scope.ServiceProvider.GetRequiredService<DemoClock>();
    var nextDay=DemoClock.StartOfDayUtc(DemoClock.LocalDate(clock.UtcNow).AddDays(1));
    var futureAttendance=await db.Appointments.AsNoTracking().CountAsync(a=>a.StartUtc>=nextDay&&
        (a.State=="llego"||a.State=="atendida"||a.State=="no_asistio"));
    if(futureAttendance>0) app.Logger.LogWarning("Found {Count} future appointments with attendance states relative to the business clock; preserved unchanged.",futureAttendance);
}
app.UseRouting();
app.UseRateLimiter();
app.Use(async (context,next)=>await DemoAuth.Gate(context,next,app.Configuration));
app.MapAuth();
app.MapGet("/health", async (MediSlotDbContext db, CancellationToken ct) =>
    await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(503));
app.MapAgenda();
app.MapPatientProfiles();
app.MapClinicalVisits();
app.MapOffers();
app.MapDoctorNotifications();
app.MapDashboard();
app.MapDemo();
if(hosted) app.MapFallbackToFile("index.html");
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
if(hosted) Console.WriteLine("[MediSlot startup] Initialization complete; starting HTTP listener.");
app.Run();

public partial class Program { }

internal static class HostedDatabase
{
    internal static string ConnectionString(string? url)
    {
        if (!Uri.TryCreate(url,UriKind.Absolute,out var uri) || uri.Scheme is not ("postgres" or "postgresql") ||
            string.IsNullOrWhiteSpace(uri.Host) || string.IsNullOrWhiteSpace(uri.AbsolutePath.Trim('/')))
            throw new InvalidOperationException("Supply the managed internal PostgreSQL DATABASE_URL.");
        var credentials=uri.UserInfo.Split(':',2);
        if(credentials.Length!=2 || credentials.Any(string.IsNullOrWhiteSpace))
            throw new InvalidOperationException("DATABASE_URL must include database credentials.");
        return new NpgsqlConnectionStringBuilder {
            Host=uri.Host,Port=uri.Port>0?uri.Port:5432,Database=Uri.UnescapeDataString(uri.AbsolutePath.Trim('/')),
            Username=Uri.UnescapeDataString(credentials[0]),Password=Uri.UnescapeDataString(credentials[1]),
            SslMode=SslMode.Require,MaxPoolSize=15,IncludeErrorDetail=false
        }.ConnectionString;
    }
}
