using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Npgsql;

namespace MediSlot.Api.Api;

// Reader/writer barrier: ordinary requests remain concurrent; reset gets exclusive access to the isolated demo.
public sealed class DemoBarrier
{
    private readonly SemaphoreSlim turnstile=new(1), mutex=new(1), room=new(1);
    private int readers;
    public async Task Enter(bool exclusive)
    {
        await turnstile.WaitAsync();
        if(exclusive){await room.WaitAsync();return;}
        turnstile.Release();
        await mutex.WaitAsync();
        if(++readers==1) await room.WaitAsync();
        mutex.Release();
    }
    public async Task Exit(bool exclusive)
    {
        if(exclusive){room.Release();turnstile.Release();return;}
        await mutex.WaitAsync();
        if(--readers==0) room.Release();
        mutex.Release();
    }
}

public static partial class Endpoints
{
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (string Hash,object Result)> DemoReceipts=new();
    private sealed record Scenario(string Id,string Titulo,string Descripcion,DateTimeOffset Reloj,string CitaId);
    private static DateTimeOffset At(int day,int hour,int minute)=>new DateTimeOffset(2026,12,day,hour,minute,0,TimeSpan.FromHours(-3));
    private static readonly Scenario[] Scenarios=[
        new("CA1","Ranking de Cardiología","Cancela CIT-0068 y consulta el ranking. PAC-022 debe ser primero.",At(17,9,0),"CIT-0068"),
        new("CA2","Oferta rechazada","Cancela CIT-0068, inicia oferta a PAC-022 y registra rechazo. Sigue PAC-014.",At(17,9,0),"CIT-0068"),
        new("CA3","Cancelación tardía","Cancela CIT-0068 a 30 minutos de la cita. No debe generarse cupo.",At(17,9,30),"CIT-0068"),
        new("CA4","Transición inválida","Abre CIT-0001 atendida; el backend rechaza pasarla a no_asistio.",At(16,12,0),"CIT-0001"),
        new("CA5","Riesgo de inasistencia","Abre CIT-0049; PAC-052 tiene marca de riesgo.",At(16,12,0),"CIT-0049"),
        new("DERMATOLOGIA","Conflicto de horario","Cancela CIT-0088; PAC-060 queda excluido y PAC-061 es primero.",At(17,10,0),"CIT-0088")
    ];
    public static bool ResetAllowed(IConfiguration config,IWebHostEnvironment environment,DemoClock clock)=>
        environment.IsDevelopment()&&clock.Enabled&&config.GetValue<bool>("AllowDemoReset")&&
        new NpgsqlConnectionStringBuilder(config.GetConnectionString("MediSlot")??"").Database=="medislot_demo";
    public static IEndpointRouteBuilder MapDemo(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/demo/escenarios",(DemoClock clock,HttpContext http)=>
            !clock.Enabled?Error(http,404,"DEMO_DESHABILITADA","Modo demo no habilitado."):
            Results.Ok(Scenarios.Select(s=>new{id=s.Id,titulo=s.Titulo,descripcion=s.Descripcion,reloj=s.Reloj})));
        app.MapPost("/api/demo/escenarios/{id}",async(string id,DemoClock clock,IConfiguration config,IWebHostEnvironment env,SeedImporter seed,
            MediSlotDbContext db,HttpContext http,CancellationToken ct)=>{
            var scenario=Scenarios.FirstOrDefault(s=>string.Equals(s.Id,id,StringComparison.OrdinalIgnoreCase));
            if(scenario is null) return Error(http,404,"ESCENARIO_NO_ENCONTRADO","Escenario inexistente.");
            var error=await ValidateReset(clock,config,env,db,http,ct);
            if(error is not null) return error;
            var receiptKey=DemoReceiptKey(http,"scenario");
            var hash=Hash(new{scenario.Id});
            if(DemoReceipts.TryGetValue(receiptKey,out var receipt))
                return receipt.Hash==hash?Results.Ok(receipt.Result):Error(http,409,"IDEMPOTENCIA_CONFLICTO","Clave usada para otro escenario.");
            await seed.ImportAsync(DataPath(config,env),ct,reset:true);
            clock.Reset(scenario.Reloj.UtcDateTime);
            var result=new{reloj=clock.Status(),rutaSugerida=$"/agenda?fecha={scenario.Reloj:yyyy-MM-dd}&centro=CEN-01&cita={scenario.CitaId}",casoId=scenario.Id};
            DemoReceipts[receiptKey]=(hash,result);
            return Results.Ok(result);
        });
        app.MapPost("/api/demo/reiniciar",async(DemoClock clock,IConfiguration config,IWebHostEnvironment env,SeedImporter seed,MediSlotDbContext db,HttpContext http,CancellationToken ct)=>{
            var error=await ValidateReset(clock,config,env,db,http,ct);
            if(error is not null) return error;
            var receiptKey=DemoReceiptKey(http,"reset");
            var hash=Hash(new{reset=true});
            if(DemoReceipts.TryGetValue(receiptKey,out var receipt))
                return receipt.Hash==hash?Results.Ok(receipt.Result):Error(http,409,"IDEMPOTENCIA_CONFLICTO","Clave ya utilizada.");
            await seed.ImportAsync(DataPath(config,env),ct,reset:true);
            clock.Reset(At(16,12,0).UtcDateTime);
            var result=new{reloj=clock.Status(),rutaSugerida="/agenda?fecha=2026-12-16&centro=CEN-01",casoId=(string?)null};
            DemoReceipts[receiptKey]=(hash,result);
            return Results.Ok(result);
        });
        return app;
    }
    private static string DataPath(IConfiguration config,IWebHostEnvironment env)=>Path.GetFullPath(config["DataPath"]??Path.Combine(env.ContentRootPath,"../../data"));
    private static string DemoReceiptKey(HttpContext http,string scope)=>scope+":"+(DemoAuth.Current(http)?.Id??http.Request.Headers["X-Usuario-Id"].ToString())+":"+http.Request.Headers["Idempotency-Key"].ToString();
    private static async Task<IResult?> ValidateReset(DemoClock clock,IConfiguration config,IWebHostEnvironment env,MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        if(!clock.Enabled) return Error(http,404,"DEMO_DESHABILITADA","Modo demo no habilitado.");
        if(!ResetAllowed(config,env,clock)) return Error(http,409,"DEMO_REINICIO_PROTEGIDO","Arranca una instancia demo aislada con AllowDemoReset.");
        if(await Actor(db,http,ct) is null||string.IsNullOrWhiteSpace(http.Request.Headers["Idempotency-Key"].ToString()))
            return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Actor demo y clave requeridos.");
        return null;
    }
}
