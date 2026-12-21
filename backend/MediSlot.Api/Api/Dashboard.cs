using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    public sealed record ReminderRequest(string Resultado);
    public sealed record ReminderDto(string CitaId,string PacienteId,DateTimeOffset Inicio,RiskDto RiesgoInasistencia,
        string Estado,string? Resultado,DateTimeOffset? RegistradoEn,
        [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] ActorIdentidadDto? Actor=null);
    public static IEndpointRouteBuilder MapDashboard(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/reportes/cupos",Reports);
        app.MapGet("/api/recordatorios",Reminders);
        app.MapPost("/api/recordatorios/{citaId}",RecordReminder);
        return app;
    }
    private static double? Rate(int numerator,int denominator)=>denominator==0?null:100d*numerator/denominator;
    private static async Task<IResult> Reports(DateOnly desde,DateOnly hasta,string centroId,string? especialidadCodigo,
        MediSlotDbContext db,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        if(desde>hasta) return Error(http,400,"PERIODO_INVALIDO","Período inválido.");
        if(!await db.Centers.AnyAsync(x=>x.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var begin=DemoClock.StartOfDayUtc(desde);var end=DemoClock.StartOfDayUtc(hasta.AddDays(1));var now=clock.UtcNow;
        var q=db.Appointments.AsNoTracking().Where(a=>a.CenterId==centroId&&a.StartUtc>=begin&&a.StartUtc<end);
        if(!string.IsNullOrEmpty(especialidadCodigo)) q=q.Where(a=>a.SpecialtyCode==especialidadCodigo);
        // Cohort = date of appointment, not the date on which the offer happened.
        var apps=await q.ToListAsync(ct);
        var ids=apps.Select(a=>a.Id).ToArray();
        var slots=await db.Slots.AsNoTracking().Where(s=>ids.Contains(s.OriginAppointmentId)).ToListAsync(ct);
        var slotIds=slots.Select(s=>s.Id).ToArray();
        var offers=await db.Offers.AsNoTracking().Where(o=>slotIds.Contains(o.SlotId)).ToListAsync(ct);
        var cancelEvents=await db.AppointmentEvents.AsNoTracking()
            .Where(e=>ids.Contains(e.AppointmentId)&&e.ToState=="cancelada").ToListAsync(ct);
        var appMap=apps.ToDictionary(a=>a.Id);
        var recovered=slots.Where(s=>s.State=="recuperado").ToArray();
        var recoveredSet=recovered.Select(s=>s.Id).ToHashSet();
        var recoveredTimes=recovered.Select(s=>offers.Single(o=>o.SlotId==s.Id&&o.Response=="acepto").RespondedAtUtc!.Value-s.ReleasedAtUtc);
        var late=cancelEvents.Count(e=>appMap[e.AppointmentId].StartUtc-e.OccurredAtUtc<TimeSpan.FromMinutes(60));
        var expired=slots.Count(s=>s.State=="perdido"||((s.State=="libre"||s.State=="ofrecido")&&appMap[s.OriginAppointmentId].StartUtc<=now));
        var specs=await db.Specialties.AsNoTracking().ToDictionaryAsync(s=>s.Code,ct);
        var bySpec=apps.Select(a=>a.SpecialtyCode).Distinct().OrderBy(c=>specs[c].Value).Select(c=>{
            var relevant=slots.Where(s=>appMap[s.OriginAppointmentId].SpecialtyCode==c).ToArray();
            var r=relevant.Count(s=>s.State=="recuperado");
            return new{especialidad=Views.Specialty(specs[c]),liberados=relevant.Length,recuperados=r,tasaRecuperacion=Rate(r,relevant.Length)};
        });
        return Results.Ok(new {liberados=slots.Count,recuperados=recovered.Length,tasaRecuperacion=Rate(recovered.Length,slots.Count),
            horasRecuperadas=recovered.Sum(s=>(appMap[s.OriginAppointmentId].EndUtc-appMap[s.OriginAppointmentId].StartUtc).TotalHours),
            tiempoPromedioRecuperacionMin=recovered.Length==0?(double?)null:recoveredTimes.Average(t=>t.TotalMinutes),
            ofertasPromedioPorRecuperacion=recovered.Length==0?(double?)null:(double)offers.Count(o=>recoveredSet.Contains(o.SlotId))/recovered.Length,
            cancelacionesTardias=late,inasistencias=apps.Count(a=>a.State=="no_asistio"),cuposVencidos=expired,recuperacionPorEspecialidad=bySpec,
            citasPorEstado=Policies.States.ToDictionary(state=>state,state=>apps.Count(a=>a.State==state))});
    }
    private static ReminderDto ReminderView(Appointment a,RiskDto risk,Reminder? r,ActorIdentidadDto? actor=null)=>
        new(a.Id,a.PatientId,DemoClock.Local(a.StartUtc),risk,r is null?"pendiente":"realizado",r?.Result,r is null?null:DemoClock.Local(r.RecordedAtUtc),actor);
    private static async Task<IResult> Reminders(DateOnly fecha,string centroId,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        if(!await db.Centers.AnyAsync(x=>x.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var begin=DemoClock.StartOfDayUtc(fecha);var end=DemoClock.StartOfDayUtc(fecha.AddDays(1));var now=clock.UtcNow;
        var apps=await db.Appointments.AsNoTracking().Where(a=>a.CenterId==centroId&&a.StartUtc>=begin&&a.StartUtc<end&&a.StartUtc>now&&
            (a.State=="agendada"||a.State=="confirmada")).ToListAsync(ct);
        var risks=await views.Risks(apps.Select(a=>a.PatientId),now,ct);
        var ids=apps.Select(a=>a.Id).ToArray();
        var reminders=await db.Reminders.AsNoTracking().Where(r=>ids.Contains(r.AppointmentId)).ToDictionaryAsync(r=>r.AppointmentId,ct);
        var actors=await views.ActorIdentities(reminders.Values.Select(r=>r.ActorId),ct);
        return Results.Ok(apps.Where(a=>risks[a.PatientId].Riesgo).OrderBy(a=>a.StartUtc).ThenByDescending(a=>risks[a.PatientId].Conteo)
            .ThenBy(a=>a.Id).Select(a=>{
                var r=reminders.GetValueOrDefault(a.Id);
                return ReminderView(a,risks[a.PatientId],r,r is not null&&DemoAuth.Current(http) is not null?Views.ResolveActor(r.ActorId,actors):null);
            }));
    }
    private static async Task<IResult> RecordReminder(string citaId,ReminderRequest request,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var actor=await Actor(db,http,ct);
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(actor is null||string.IsNullOrWhiteSpace(key)) return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Actor demo y clave requeridos.");
        if(actor.Role!="secretaria") return Error(http,409,"ACTOR_NO_PERMITIDO","Solo la secretaria puede registrar recordatorios.");
        if(request.Resultado is not ("contesto" or "no_contesto")) return Error(http,400,"ENTRADA_INVALIDA","Resultado no válido.");
        var scope=$"reminder:{citaId}:{actor.Id}";var hash=Hash(request);
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        await Lock(db,"operation:"+scope+":"+key,ct);
        var receipt=await db.OperationReceipts.FindAsync([scope,key],ct);
        if(receipt is not null) return receipt.PayloadHash==hash?Replay(receipt):Error(http,409,"IDEMPOTENCIA_CONFLICTO","La clave se usó con otro contenido.");
        await Lock(db,"appointment:"+citaId,ct);
        var a=await db.Appointments.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==citaId,ct);
        if(a is null) return Error(http,404,"CITA_NO_ENCONTRADA","Cita inexistente.");
        var now=clock.UtcNow;
        if(a.CenterId!=actor.CenterId||a.StartUtc<=now||a.State is not ("agendada" or "confirmada")) return Error(http,409,"CITA_NO_ELEGIBLE","Cita no elegible para recordatorio.");
        var risk=(await views.Risks([a.PatientId],now,ct))[a.PatientId];
        if(!risk.Riesgo) return Error(http,409,"CITA_NO_ELEGIBLE","No existe marca de riesgo.");
        if(await db.Reminders.AnyAsync(r=>r.AppointmentId==citaId,ct)) return Error(http,409,"RECORDATORIO_EXISTE","Ya se registró un recordatorio para esta cita.");
        var r=new Reminder{AppointmentId=citaId,ActorId=actor.Id,Result=request.Resultado,RecordedAtUtc=now};
        db.Reminders.Add(r);
        var identity=DemoAuth.Current(http) is DemoUser user?Views.ActorIdentity(user):null;
        var json=JsonSerializer.Serialize(ReminderView(a,risk,r,identity),JsonOptions);
        db.OperationReceipts.Add(new(){Scope=scope,Key=key,PayloadHash=hash,ResultJson=json,CreatedAtUtc=now});
        await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);
        return Results.Text(json,"application/json",Encoding.UTF8,200);
    }
}
