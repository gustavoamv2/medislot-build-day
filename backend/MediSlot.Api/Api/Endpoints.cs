using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    public sealed record TransitionRequest(string Destino,int Version);
    public sealed record ClockRequest(DateTimeOffset Ahora);

    public static IEndpointRouteBuilder MapAgenda(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/sistema/reloj",(DemoClock clock)=>Results.Ok(clock.Status()));
        app.MapGet("/api/secretarias",async (MediSlotDbContext db,HttpContext http,CancellationToken ct)=>{
            var user=DemoAuth.Current(http);var actorId=user?.Id;var userName=user?.Name;
            if(user is not null)
            {
                var centers=DemoAuth.AuthorizedCenters(http);
                if(http.Request.Query.ContainsKey("centroId")) centers=[DemoAuth.EffectiveCenter(http)!];
                return Results.Ok(centers.Select(c=>new{id=user.Id,nombre=user.Name,rol=user.Role,centroId=c}));
            }
            return Results.Ok(await db.Actors.AsNoTracking().Where(x=>x.Role!="medico"&&(actorId==null||x.Id==actorId)).OrderBy(x=>x.Id)
                .Select(x=>new{id=x.Id,nombre=userName??x.Name,rol=x.Role,centroId=x.CenterId}).ToListAsync(ct));
        });
        app.MapGet("/api/catalogos",async (MediSlotDbContext db,HttpContext http,CancellationToken ct)=>{
            var user=DemoAuth.Current(http);
            var centers=DemoAuth.AuthorizedCenters(http);
            if(user is not null&&http.Request.Query.ContainsKey("centroId")) centers=[DemoAuth.EffectiveCenter(http)!];
            var catalog=db.Professionals.AsNoTracking().Where(x=>user==null||centers.Contains(x.CenterId));
            if(user?.Role=="medico") catalog=catalog.Where(x=>x.Id==user.ProfessionalId);
            if(user?.Role=="jefatura") catalog=catalog.Where(x=>false);
            var professionals=await catalog.OrderBy(x=>x.Id).ToListAsync(ct);
            var ids=professionals.Select(x=>x.Id).ToArray();
            var profiles=user is null?new Dictionary<string,ProfessionalProfile>():await db.ProfessionalProfiles.AsNoTracking()
                .Where(p=>ids.Contains(p.ProfessionalId)).ToDictionaryAsync(p=>p.ProfessionalId,ct);
            return Results.Ok(new {
            centros=await db.Centers.AsNoTracking().Where(x=>user==null||centers.Contains(x.Id)).OrderBy(x=>x.Id).Select(x=>new{id=x.Id,nombre=x.Name,codigoDeis=x.DeisCode,regionCodigo=x.RegionCode,comunaCodigo=x.CommuneCode}).ToListAsync(ct),
            profesionales=professionals.Select(x=>new ProfesionalCatalogoDto(x.Id,x.CenterId,x.SpecialtyCode,Views.ProfessionalIdentity(x.Id,profiles.GetValueOrDefault(x.Id)).NombreCompleto)),
            boxes=await db.Boxes.AsNoTracking().Where(x=>user==null||centers.Contains(x.CenterId)).OrderBy(x=>x.CenterId).ThenBy(x=>x.Id).Select(x=>new{id=x.Id,centroId=x.CenterId}).ToListAsync(ct),
            especialidades=(await db.Specialties.AsNoTracking().OrderBy(x=>x.Value).ToListAsync(ct)).Select(Views.Specialty),
            estados=Policies.States,
            tiposConsulta=await db.ConsultationTypes.AsNoTracking().Select(x=>new{codigo=x.Code,valor=x.Value}).ToListAsync(ct),
            tiposIdentificador=await db.IdentifierTypes.AsNoTracking().Select(x=>new{codigo=x.Code,valor=x.Value}).ToListAsync(ct)
        });});
        app.MapGet("/api/citas/buscar",SearchAppointments);
        app.MapGet("/api/agenda",Agenda);
        app.MapGet("/api/medicos/me/agenda",Agenda);
        app.MapGet("/api/lista-espera",WaitList);
        app.MapPost("/api/citas/{id}/transiciones",Transition);
        app.MapGet("/api/cupos",ListSlots);
        app.MapGet("/api/cupos/{id}/candidatos",async (string id,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)=>{
            var slot=await db.Slots.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id,ct);
            if(slot is null) return Error(http,404,"CUPO_NO_ENCONTRADO","Cupo inexistente.");
            var candidates=await views.Candidates(slot,clock.UtcNow,ct);
            if(DemoAuth.Current(http) is not null) candidates=candidates with {Excluidos=candidates.Excluidos.Where(x=>x.CodigoExclusion!="CENTRO_DISTINTO").ToArray()};
            return Results.Ok(candidates);
        });
        app.MapGet("/api/cupos/{id}/ofertas",async(string id,MediSlotDbContext db,Views views,HttpContext http,CancellationToken ct)=>{
            if(!await db.Slots.AnyAsync(x=>x.Id==id,ct)) return Error(http,404,"CUPO_NO_ENCONTRADO","Cupo inexistente.");
            return Results.Ok(await views.Offers(await db.Offers.AsNoTracking().Where(x=>x.SlotId==id).OrderBy(x=>x.CreatedAtUtc).ThenBy(x=>x.Id).ToListAsync(ct),ct));
        });
        app.MapPost("/api/demo/reloj",AdvanceClock);
        return app;
    }
    private static async Task<IResult> Agenda(DateOnly fecha,string centroId,string? profesionalId,string? boxId,string? especialidadCodigo,string? estado,
        MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http);
        if(user?.Role=="medico")
        {
            if(profesionalId is not null&&profesionalId!=user.ProfessionalId) return Error(http,403,"ACCESO_DENEGADO","Agenda ajena no autorizada.");
            profesionalId=user.ProfessionalId;
        }
        if(!await db.Centers.AnyAsync(x=>x.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var start=DemoClock.StartOfDayUtc(fecha); var end=DemoClock.StartOfDayUtc(fecha.AddDays(1));
        var q=db.Appointments.AsNoTracking().Where(x=>x.CenterId==centroId&&x.StartUtc>=start&&x.StartUtc<end);
        if(!string.IsNullOrEmpty(profesionalId)) q=q.Where(x=>x.ProfessionalId==profesionalId);
        if(!string.IsNullOrEmpty(boxId)) q=q.Where(x=>x.BoxId==boxId);
        if(!string.IsNullOrEmpty(especialidadCodigo)) q=q.Where(x=>x.SpecialtyCode==especialidadCodigo);
        if(estado is not null && !Policies.IsKnownState(estado)) return Error(http,400,"ESTADO_INVALIDO","El estado de cita no existe.");
        var now=clock.UtcNow;
        var day=await q.OrderBy(x=>x.StartUtc).ThenBy(x=>x.BoxId).ThenBy(x=>x.Id).ToListAsync(ct);
        var totals=Policies.States.ToDictionary(s=>s,s=>day.Count(x=>x.State==s));
        var apps=day.Where(x=>estado==null||x.State==estado);
        return Results.Ok(new{ahora=DemoClock.Local(now),citas=await views.Appointments(apps,now,ct),totales=totals});
    }
    private static async Task<IResult> WaitList(string centroId,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        if(!await db.Centers.AnyAsync(c=>c.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var entries=await db.WaitEntries.AsNoTracking().Where(w=>w.CenterId==centroId&&w.Active).ToListAsync(ct);
        var specs=await db.Specialties.AsNoTracking().ToDictionaryAsync(s=>s.Code,ct);
        var identities=await views.PatientIdentities(entries.Select(w=>w.PatientId),clock.UtcNow,ct);
        return Results.Ok(new{centroId,pacientes=entries.OrderBy(w=>Policies.PriorityRank(w.Priority)).ThenBy(w=>w.EntryDate).ThenBy(w=>w.PatientId,StringComparer.Ordinal)
            .Select(w=>new{pacienteId=w.PatientId,prioridad=w.Priority,fechaIngreso=w.EntryDate,centroId=w.CenterId,especialidad=Views.Specialty(specs[w.SpecialtyCode]),paciente=identities.GetValueOrDefault(w.PatientId)})});
    }
    private static async Task<IResult> ListSlots(DateOnly fecha,string centroId,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        if(!await db.Centers.AnyAsync(x=>x.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var start=DemoClock.StartOfDayUtc(fecha); var end=DemoClock.StartOfDayUtc(fecha.AddDays(1));
        var slots=await (from s in db.Slots.AsNoTracking() join a in db.Appointments.AsNoTracking() on s.OriginAppointmentId equals a.Id
            where a.CenterId==centroId&&a.StartUtc>=start&&a.StartUtc<end orderby a.StartUtc select s).ToListAsync(ct);
        var now=clock.UtcNow; var result=new List<CupoDto>();
        foreach(var s in slots) result.Add(await views.Slot(s,now,ct));
        return Results.Ok(result);
    }
    private static async Task<IResult> Transition(string id,TransitionRequest request,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var actor=await Actor(db,http,ct);
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(actor is null||string.IsNullOrWhiteSpace(key)) return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Se requiere actor demo e Idempotency-Key.");
        if(actor.Role!="secretaria") return Error(http,409,"ACTOR_NO_PERMITIDO","Solo la secretaria puede modificar citas.");
        if(DemoAuth.Current(http) is not null&&request.Destino=="atendida")
            return Error(http,403,"ATENCION_MEDICA_REQUERIDA","El médico tratante debe registrar y cerrar la atención.");
        if(string.IsNullOrWhiteSpace(request.Destino)||request.Version<1) return Error(http,400,"ENTRADA_INVALIDA","Destino y versión son obligatorios.");
        if(!Policies.IsKnownState(request.Destino)) return Error(http,400,"ESTADO_INVALIDO","El estado de cita no existe.");
        var scope=$"transition:{id}:{actor.Id}";
        var hash=Hash(request);
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        await Lock(db,"operation:"+scope+":"+key,ct);
        var receipt=await db.OperationReceipts.FindAsync([scope,key],ct);
        if(receipt is not null) return receipt.PayloadHash==hash?Replay(receipt):Error(http,409,"IDEMPOTENCIA_CONFLICTO","La clave se usó con otro contenido.");
        await Lock(db,"appointment:"+id,ct);
        var a=await db.Appointments.SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(a is null) return Error(http,404,"CITA_NO_ENCONTRADA","Cita inexistente.");
        if(a.CenterId!=actor.CenterId) return Error(http,409,"CENTRO_DISTINTO","La cita no corresponde al centro del actor.");
        if(a.Version!=request.Version) return Error(http,409,"VERSION_CONFLICTO","La cita cambió. Actualiza la agenda.");
        if(!Policies.CanTransition(a.State,request.Destino)) return Error(http,409,"TRANSICION_INVALIDA",$"No se permite pasar de {a.State} a {request.Destino}.");
        var now=clock.UtcNow;
        if(!Policies.CanRecordStateOnDate(request.Destino,a.StartUtc,now))
            return Error(http,409,"CITA_FECHA_FUTURA","No se puede registrar asistencia o resultado antes de la fecha de la cita.");
        var previous=a.State; a.State=request.Destino; a.Version++;
        var change=new AppointmentEvent{Id=Guid.NewGuid().ToString("N"),AppointmentId=a.Id,ActorId=actor.Id,FromState=previous,ToState=a.State,OccurredAtUtc=now,CorrelationId=http.TraceIdentifier};
        db.AppointmentEvents.Add(change);
        if(a.State is "confirmada" or "llego" or "no_asistio" or "cancelada")
            QueueDoctorNotification(db,a,change,a.State=="cancelada"?"cita_cancelada":"cita_actualizada");
        Slot? slot=null;
        if(Policies.ReleasesSlot(a.State,a.StartUtc,now))
        {
            slot=new(){Id="CUPO-"+a.Id,OriginAppointmentId=a.Id,State="libre",ReleasedAtUtc=now};
            db.Slots.Add(slot);
        }
        await db.SaveChangesAsync(ct);
        var dto=(await views.Appointments([a],now,ct))[0];
        var result=new{cita=dto,cupoLiberado=slot is null?null:await views.Slot(slot,now,ct),
            motivoNoLiberacion=slot is null?(a.State=="cancelada"?"La cancelación se realizó con menos de 60 minutos de antelación.":a.State=="no_asistio"?"La inasistencia no libera cupo.":null):null};
        var json=JsonSerializer.Serialize(result,JsonOptions);
        db.OperationReceipts.Add(new(){Scope=scope,Key=key,PayloadHash=hash,ResultJson=json,CreatedAtUtc=now});
        await db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        return Results.Text(json,"application/json",Encoding.UTF8,200);
    }
    private static async Task<IResult> AdvanceClock(ClockRequest request,DemoClock clock,MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        if(!clock.Enabled) return Error(http,404,"DEMO_DESHABILITADA","Modo demo no habilitado.");
        var actor=await Actor(db,http,ct);
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(actor is null||string.IsNullOrWhiteSpace(key)) return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Actor demo y clave requeridos.");
        if(!clock.Advance(request.Ahora.UtcDateTime)) return Error(http,409,"RELOJ_INVALIDO","No se puede retroceder el reloj de demo.");
        // The clock lives in memory for this isolated development instance and resets on API restart.
        return Results.Ok(clock.Status());
    }
    internal static async Task<DemoActor?> Actor(MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var id=DemoAuth.Current(http)?.Id??http.Request.Headers["X-Usuario-Id"].ToString();
        var actor=string.IsNullOrWhiteSpace(id)?null:await db.Actors.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id,ct);
        // AsNoTracking: change only this request's operational center. The stored
        // actor and all audit references keep the same authenticated identity.
        if(actor is not null&&DemoAuth.Current(http)?.Role=="secretaria"&&
            DemoAuth.EffectiveCenter(http) is string center&&DemoAuth.AuthorizedCenters(http).Contains(center))
            actor.CenterId=center;
        return actor;
    }
    internal static Task Lock(MediSlotDbContext db,string key,CancellationToken ct)
        => db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key},0))",ct);
    internal static string Hash(object payload)=>Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(payload,JsonOptions)));
    internal static IResult Replay(OperationReceipt receipt)=>Results.Text(receipt.ResultJson,"application/json",Encoding.UTF8,200);
    internal static IResult Error(HttpContext http,int status,string code,string detail)=>Results.Json(new{
        type="about:blank",title=status switch {409=>"Conflicto",404=>"No encontrado",415=>"Tipo de contenido no admitido",>=500=>"Error interno",_=>"Entrada inválida"},
        status,detail,codigo=code,correlationId=http.TraceIdentifier},statusCode:status,contentType:"application/problem+json");
}
