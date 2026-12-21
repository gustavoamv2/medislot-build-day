using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public sealed record ClinicalVisitDto(string CitaId,string ProfesionalId,string ProfesionalNombre,string ActorId,DateTimeOffset RegistradaEn,
    string Motivo,string Hallazgos,string Resultado,string? Observaciones,SpecialtyDto Especialidad,bool DatosFicticios=true,string Fuente="simulada",ActorIdentidadDto? Actor=null);
public sealed record ClinicalVisitStatusDto(string CitaId,string PacienteId,string Estado,int Version,bool PuedeRegistrar,SpecialtyDto Especialidad,ClinicalVisitDto? Atencion);

public static partial class Endpoints
{
    public sealed record ClinicalVisitRequest(int Version,string Motivo,string Hallazgos,string Resultado,string? Observaciones);
    public static void MapClinicalVisits(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/citas/{id}/atencion",GetVisit);
        app.MapPost("/api/citas/{id}/atencion",CloseVisit);
    }

    private static bool CanOwnVisit(Appointment a,DemoUser user)=>user.Role=="medico"&&a.CenterId==user.CenterId&&a.ProfessionalId==user.ProfessionalId;
    internal static ClinicalVisitDto VisitDto(ClinicalVisit v,DemoUser actor,SpecialtyDto specialty)=>new(v.AppointmentId,v.ProfessionalId,actor.Name,v.ActorId,
        DemoClock.Local(v.RecordedAtUtc),v.Reason,v.Findings,v.Outcome,v.Observations,specialty,Actor:Views.ActorIdentity(actor));
    private static async Task<ClinicalVisitStatusDto> VisitStatus(Appointment a,ClinicalVisit? v,
        MediSlotDbContext db,DateTime now,CancellationToken ct)
    {
        var specialty=Views.Specialty(await db.Specialties.AsNoTracking().SingleAsync(s=>s.Code==a.SpecialtyCode,ct));
        var actor=v is null?null:await db.DemoUsers.AsNoTracking().SingleAsync(u=>u.Id==v.ActorId,ct);
        return new(a.Id,a.PatientId,a.State,a.Version,a.State=="llego"&&v is null&&Policies.CanRecordStateOnDate("atendida",a.StartUtc,now),
            specialty,v is null?null:VisitDto(v,actor!,specialty));
    }

    private static async Task<IResult> GetVisit(string id,MediSlotDbContext db,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        var a=await db.Appointments.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(a is null||!CanOwnVisit(a,user)) return Error(http,403,"ACCESO_DENEGADO","La cita no pertenece a tu agenda.");
        var note=await db.ClinicalVisits.AsNoTracking().SingleOrDefaultAsync(x=>x.AppointmentId==id,ct);
        return Results.Ok(await VisitStatus(a,note,db,clock.UtcNow,ct));
    }

    private static bool ValidText(string? value,int max)=>!string.IsNullOrWhiteSpace(value)&&value.Length<=max;
    private static async Task<IResult> CloseVisit(string id,ClinicalVisitRequest request,MediSlotDbContext db,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        if(user.Role!="medico") return Error(http,403,"ACCESO_DENEGADO","Solo el médico tratante puede registrar la atención.");
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(string.IsNullOrWhiteSpace(key)||key.Length>128||request.Version<1||!ValidText(request.Motivo,1000)||!ValidText(request.Hallazgos,4000)||
            !ValidText(request.Resultado,2000)||request.Observaciones?.Length>2000)
            return Error(http,400,"ENTRADA_INVALIDA","Motivo, hallazgos, resultado, versión y clave de idempotencia son obligatorios; respeta los límites del formulario.");
        var hash=Hash(request);
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        // Same appointment lock as existing transitions prevents concurrent completion and conflicting versions.
        await Lock(db,"appointment:"+id,ct);
        var a=await db.Appointments.SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(a is null||!CanOwnVisit(a,user)) return Error(http,403,"ACCESO_DENEGADO","La cita no pertenece a tu agenda.");
        var previous=await db.ClinicalVisits.AsNoTracking().SingleOrDefaultAsync(x=>x.AppointmentId==id,ct);
        if(previous is not null)
        {
            if(previous.ActorId==user.Id&&previous.IdempotencyKey==key&&previous.PayloadHash==hash)
                return Results.Ok(await VisitStatus(a,previous,db,clock.UtcNow,ct));
            return Error(http,409,"ATENCION_YA_REGISTRADA","La atención ya fue cerrada y no se puede sobrescribir.");
        }
        if(a.Version!=request.Version) return Error(http,409,"VERSION_CONFLICTO","La cita cambió; actualiza la agenda.");
        if(a.State!="llego") return Error(http,409,"TRANSICION_INVALIDA","Registra la llegada en admisión antes de cerrar la atención.");
        var now=clock.UtcNow;
        if(!Policies.CanRecordStateOnDate("atendida",a.StartUtc,now))
            return Error(http,409,"CITA_FECHA_FUTURA","No se puede registrar una atencion antes de la fecha de la cita.");
        var actor=await db.Actors.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==user.Id&&x.Role=="medico",ct);
        if(actor is null||actor.CenterId!=a.CenterId) return Error(http,403,"ACCESO_DENEGADO","Profesional no habilitado para registrar esta atención.");
        var note=new ClinicalVisit{AppointmentId=a.Id,ActorId=user.Id,ProfessionalId=a.ProfessionalId,Reason=request.Motivo.Trim(),Findings=request.Hallazgos.Trim(),
            Outcome=request.Resultado.Trim(),Observations=string.IsNullOrWhiteSpace(request.Observaciones)?null:request.Observaciones.Trim(),RecordedAtUtc=now,
            IdempotencyKey=key,PayloadHash=hash,CorrelationId=http.TraceIdentifier,IsSynthetic=true};
        db.ClinicalVisits.Add(note);
        a.State="atendida";a.Version++;
        db.AppointmentEvents.Add(new(){Id=Guid.NewGuid().ToString("N"),AppointmentId=a.Id,ActorId=user.Id,FromState="llego",ToState="atendida",OccurredAtUtc=now,CorrelationId=http.TraceIdentifier});
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Ok(await VisitStatus(a,note,db,clock.UtcNow,ct));
    }
}
