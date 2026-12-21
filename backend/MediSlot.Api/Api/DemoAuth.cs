using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using MediSlot.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static class DemoAuth
{
    private const string Cookie = "medislot_session";
    private const string UserKey = "medislot.auth.user";
    private const string CentersKey = "medislot.auth.centers";
    private const string CenterKey = "medislot.auth.center";
    private static string Digest(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    private static readonly PasswordHasher<DemoUser> Hasher = new();
    private static readonly DemoUser Dummy = new();
    private static readonly string DummyHash = Hasher.HashPassword(Dummy, Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
    public static DemoUser? Current(HttpContext http) => http.Items[UserKey] as DemoUser;
    internal static string[] AuthorizedCenters(HttpContext http) => http.Items[CentersKey] as string[] ?? [];
    internal static string? EffectiveCenter(HttpContext http) => http.Items[CenterKey] as string;
    private static Task<string[]> LoadCenters(DemoUser user,MediSlotDbContext db,CancellationToken ct)=>
        db.Centers.AsNoTracking().Where(c=>c.Id==user.CenterId||
            (user.Role=="secretaria"&&db.SecretaryCenterGrants.Any(g=>g.UserId==user.Id&&g.CenterId==c.Id)))
            .OrderBy(c=>c.Id).Select(c=>c.Id).ToArrayAsync(ct);
    public static bool Clinical(IConfiguration config) => config["Auth:Mode"] != "legacy";
    public static bool Hosted(IConfiguration config) => config.GetValue<bool>("HostedDemo");
    public static void ValidateMode(IConfiguration config, IWebHostEnvironment env)
    {
        if (Hosted(config))
        {
            if (!env.IsProduction() || !config.GetValue<bool>("DemoMode") || config["Auth:Mode"] != "clinical" || config.GetValue<bool>("AllowDemoReset"))
                throw new InvalidOperationException("Hosted demo requires Production, clinical auth, DemoMode and disabled reset.");
            var password=config["Auth:DemoPassword"];
            if (string.IsNullOrWhiteSpace(password) || password.Length<20 || password=="MediSlotDemo-2026!")
                throw new InvalidOperationException("Configure a new private hosted demo password of at least 20 characters.");
            return;
        }
        if (!env.IsDevelopment() || !config.GetValue<bool>("DemoMode"))
            throw new InvalidOperationException("This demo API requires an isolated Development environment with DemoMode enabled.");
        if (config["Auth:Mode"] is not ("legacy" or "clinical"))
            throw new InvalidOperationException("Specify Auth__Mode=clinical or legacy explicitly.");
    }

    public sealed record LoginRequest(string Usuario,string Contrasena);
    public static void MapAuth(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/auth/login", Login).RequireRateLimiting("demo-login");
        app.MapGet("/api/auth/me", async (HttpContext http,MediSlotDbContext db,CancellationToken ct) =>
            Results.Ok(await SessionDto(Current(http)!,db,ct,http)));
        app.MapPost("/api/auth/logout", Logout);
    }

    private static bool HostedRequest(HttpContext http)=>Hosted(http.RequestServices.GetRequiredService<IConfiguration>());
    private static async Task<object> SessionDto(DemoUser user,MediSlotDbContext db,CancellationToken ct,HttpContext http)
    {
        var ids=await LoadCenters(user,db,ct);
        var centers=await db.Centers.AsNoTracking().Where(c=>ids.Contains(c.Id)).OrderBy(c=>c.Id).Select(c=>new{id=c.Id,nombre=c.Name}).ToListAsync(ct);
        var permissions=user.Role switch {
            "secretaria" => new[]{"agenda:read","agenda:write","ofertas:write","recordatorios:write","paciente:read"},
            "medico" => new[]{"agenda:read","paciente:read","ficha:read"},
            _ => new[]{"reportes:read","ofertas:read"}
        };
        if(user.CanResetDemo && !HostedRequest(http)) permissions=[..permissions,"demo:reset"];
        return new {usuarioId=user.Id,nombreCompleto=user.Name,rol=user.Role,centros=centers,profesionalId=user.ProfessionalId,permisos=permissions};
    }

    private static async Task<IResult> Login(LoginRequest request,HttpContext http,MediSlotDbContext db,CancellationToken ct)
    {
        if(string.IsNullOrWhiteSpace(request.Usuario)||string.IsNullOrWhiteSpace(request.Contrasena)||request.Usuario.Length>128||request.Contrasena.Length>256)
            return Endpoints.Error(http,401,"CREDENCIALES_INVALIDAS","Usuario o contraseña incorrectos.");
        var login=request.Usuario.Trim().ToLowerInvariant();
        var user=await db.DemoUsers.AsNoTracking().SingleOrDefaultAsync(u=>u.Login==login,ct);
        if(user is null&&DemoIdentitySeed.LegacyProfessionalId(login) is string legacyProf)
            user=await db.DemoUsers.AsNoTracking().SingleOrDefaultAsync(u=>u.Role=="medico"&&u.ProfessionalId==legacyProf,ct);
        var valid=Hasher.VerifyHashedPassword(user??Dummy,user?.PasswordHash??DummyHash,request.Contrasena)!=PasswordVerificationResult.Failed;
        if(user is null||!valid) return Endpoints.Error(http,401,"CREDENCIALES_INVALIDAS","Usuario o contraseña incorrectos.");
        if(http.Request.Cookies.TryGetValue(Cookie,out var previous)&&previous.Length<=256)
        {
            var hash=Digest(previous);
            await db.DemoSessions.Where(s=>s.TokenHash==hash).ExecuteDeleteAsync(ct);
        }
        var token=Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expiry=DateTime.UtcNow.AddHours(8);
        db.DemoSessions.Add(new(){TokenHash=Digest(token),UserId=user.Id,ExpiresAtUtc=expiry});
        await db.SaveChangesAsync(ct);
        http.Response.Cookies.Append(Cookie,token,new CookieOptions { HttpOnly=true,Secure=HostedRequest(http)||http.Request.IsHttps,SameSite=SameSiteMode.Strict,Path="/",Expires=new DateTimeOffset(expiry) });
        return Results.Ok(await SessionDto(user,db,ct,http));
    }

    private static async Task<IResult> Logout(HttpContext http,MediSlotDbContext db,CancellationToken ct)
    {
        if(http.Request.Cookies.TryGetValue(Cookie,out var token)&&token.Length<=256)
        {
            var hash=Digest(token);
            await db.DemoSessions.Where(s=>s.TokenHash==hash).ExecuteDeleteAsync(ct);
        }
        http.Response.Cookies.Delete(Cookie,new CookieOptions{HttpOnly=true,Secure=HostedRequest(http)||http.Request.IsHttps,SameSite=SameSiteMode.Strict,Path="/"});
        return Results.NoContent();
    }

    // Explicit endpoint allowlist, fail closed for newly added API routes until granted a role.
    public static async Task Gate(HttpContext http,RequestDelegate next,IConfiguration config)
    {
        if(!http.Request.Path.StartsWithSegments("/api")){await next(http);return;}
        var route=(http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText?.ToLowerInvariant();
        if(!Clinical(config))
        {
            if(http.Request.Path.StartsWithSegments("/api/auth")||http.Request.Path.StartsWithSegments("/api/pacientes")||http.Request.Path.StartsWithSegments("/api/medicos")||http.Request.Path.StartsWithSegments("/api/notificaciones")||route is "/api/citas/{id}/atencion" or "/api/citas/buscar")
            {await Endpoints.Error(http,404,"MODO_CLINICO_DESHABILITADO","Modo clínico no habilitado.").ExecuteAsync(http);return;}
            await next(http);return;
        }
        http.Response.Headers.CacheControl="no-store";
        var isPost=HttpMethods.IsPost(http.Request.Method);
        var needsCsrf=!HttpMethods.IsGet(http.Request.Method)&&!HttpMethods.IsHead(http.Request.Method);
        if(route=="/api/auth/login"&&isPost)
        {
            if(http.Request.Headers["X-MediSlot-CSRF"]!="1"){await Endpoints.Error(http,403,"CSRF_REQUERIDO","Falta la cabecera de protección de la operación.").ExecuteAsync(http);return;}
            await next(http);return;
        }
        var db=http.RequestServices.GetRequiredService<MediSlotDbContext>();
        var ct=http.RequestAborted;
        DemoUser? user=null;
        if(http.Request.Cookies.TryGetValue(Cookie,out var token)&&token.Length<=256)
        {
            var hash=Digest(token);var now=DateTime.UtcNow;
            user=await (from s in db.DemoSessions.AsNoTracking() join u in db.DemoUsers.AsNoTracking() on s.UserId equals u.Id
                        where s.TokenHash==hash&&s.ExpiresAtUtc>now select u).SingleOrDefaultAsync(ct);
        }
        if(user is null){await Endpoints.Error(http,401,"SESION_REQUERIDA","Inicia sesión para continuar.").ExecuteAsync(http);return;}
        if(needsCsrf&&http.Request.Headers["X-MediSlot-CSRF"]!="1")
        {await Endpoints.Error(http,403,"CSRF_REQUERIDO","Falta la cabecera de protección de la operación.").ExecuteAsync(http);return;}
        http.Items[UserKey]=user;
        http.User=new ClaimsPrincipal(new ClaimsIdentity(new[]{new Claim(ClaimTypes.NameIdentifier,user.Id),new Claim(ClaimTypes.Role,user.Role)},"medislot-demo"));
        var allowed=route switch {
            "/api/auth/me" or "/api/auth/logout" or "/api/sistema/reloj" or "/api/catalogos" => true,
            "/api/agenda" or "/api/citas/buscar" => user.Role is "secretaria" or "medico",
            "/api/medicos/me/agenda" or "/api/notificaciones" or "/api/notificaciones/resumen" or "/api/notificaciones/{id}/leer" => user.Role=="medico",
            "/api/citas/{id}/atencion" => user.Role=="medico",
            "/api/pacientes/{id}/resumen" or "/api/pacientes/{id}/asistencias" => user.Role is "secretaria" or "medico",
            // The handler audits access decisions for every authenticated role, and permits physicians only.
            "/api/pacientes/{id}/ficha" => true,
            "/api/secretarias" or "/api/lista-espera" or "/api/cupos" or "/api/cupos/{id}/candidatos" or "/api/citas/{id}/transiciones" or "/api/ofertas/{id}/respuesta" or "/api/recordatorios" or "/api/recordatorios/{citaid}" => user.Role=="secretaria",
            "/api/cupos/{id}/ofertas" => user.Role=="secretaria"||(!isPost&&user.Role=="jefatura"),
            "/api/ofertas" => user.Role is "secretaria" or "jefatura",
            "/api/reportes/cupos" => user.Role=="jefatura",
            "/api/demo/escenarios" or "/api/demo/escenarios/{id}" or "/api/demo/reiniciar" or "/api/demo/reloj" => user.CanResetDemo && !Hosted(config),
            _ => false
        };
        if(!allowed){await Denied(http);return;}
        var centers=await LoadCenters(user,db,ct);
        if(!centers.Contains(user.CenterId)){await Denied(http);return;}
        http.Items[CentersKey]=centers;
        string? requestedCenter=null;
        if(http.Request.Query.TryGetValue("centroId",out var center))
        {
            if(center.Count!=1||!centers.Contains(center[0])){await Denied(http);return;}
            requestedCenter=center[0];
        }
        var id=http.Request.RouteValues.GetValueOrDefault("id")?.ToString();
        string? resourceCenter=null;
        if(route is "/api/cupos/{id}/candidatos" or "/api/cupos/{id}/ofertas")
            resourceCenter=await (from s in db.Slots join a in db.Appointments on s.OriginAppointmentId equals a.Id where s.Id==id select a.CenterId).SingleOrDefaultAsync(ct);
        if(route=="/api/ofertas/{id}/respuesta")
            resourceCenter=await (from o in db.Offers join s in db.Slots on o.SlotId equals s.Id join a in db.Appointments on s.OriginAppointmentId equals a.Id where o.Id==id select a.CenterId).SingleOrDefaultAsync(ct);
        if(route=="/api/citas/{id}/transiciones"||route=="/api/recordatorios/{citaid}")
        {
            var citaId=id??http.Request.RouteValues.GetValueOrDefault("citaId")?.ToString();
            resourceCenter=await db.Appointments.Where(a=>a.Id==citaId).Select(a=>a.CenterId).SingleOrDefaultAsync(ct);
        }
        // Center inferred from the stored resource, not the client. Explicit
        // query and resource must agree. Do not change the persisted session's
        // primary center or share active selection across tabs.
        if(resourceCenter is not null&&(!centers.Contains(resourceCenter)||
            (requestedCenter is not null&&requestedCenter!=resourceCenter))){await Denied(http);return;}
        http.Items[CenterKey]=resourceCenter??requestedCenter??user.CenterId;
        await next(http);
    }
    private static Task Denied(HttpContext http)=>Endpoints.Error(http,403,"ACCESO_DENEGADO","No tienes permiso para acceder a este recurso.").ExecuteAsync(http);
}
