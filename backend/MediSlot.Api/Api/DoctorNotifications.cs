using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    public static void MapDoctorNotifications(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/notificaciones",ListNotifications);
        app.MapGet("/api/notificaciones/resumen",NotificationSummary);
        app.MapPatch("/api/notificaciones/{id}/leer",ReadNotification);
    }

    // Call only inside the transaction creating the authoritative appointment event.
    // The unique event/recipient pair plus operation receipt prevents duplicate notifications.
    private static void QueueDoctorNotification(MediSlotDbContext db,Appointment appointment,AppointmentEvent source,string kind)
    {
        db.DoctorNotifications.Add(new DoctorNotification{
            Id=$"NOT-{source.Id}-{appointment.ProfessionalId}",AppointmentEventId=source.Id,
            AppointmentId=appointment.Id,ProfessionalId=appointment.ProfessionalId,CenterId=appointment.CenterId,
            Kind=kind,CreatedAtUtc=DateTime.UtcNow});
    }

    private static IQueryable<DoctorNotification> NotificationScope(MediSlotDbContext db,DemoUser user) =>
        db.DoctorNotifications.Where(n=>n.ProfessionalId==user.ProfessionalId&&n.CenterId==user.CenterId&&
            db.Appointments.Any(a=>a.Id==n.AppointmentId&&a.ProfessionalId==user.ProfessionalId&&a.CenterId==user.CenterId));

    private static async Task<IResult> NotificationSummary(MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        var scope=NotificationScope(db,user).AsNoTracking();
        var counts=await scope.GroupBy(n=>1).Select(g=>new{total=g.Count(),noLeidas=g.Count(n=>n.ReadAtUtc==null)}).SingleOrDefaultAsync(ct);
        return Results.Ok(counts??new{total=0,noLeidas=0});
    }

    private static async Task<IResult> ListNotifications(bool? soloNoLeidas,int? pagina,int? tamanoPagina,
        MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        var page=pagina??1;
        var size=tamanoPagina??20;
        if(page<1||size is <1 or >100||(long)(page-1)*size>int.MaxValue)
            return Error(http,400,"PAGINA_INVALIDA","Pagina desde 1 y tamano entre 1 y 100.");
        var scope=NotificationScope(db,user).AsNoTracking();
        if(soloNoLeidas==true) scope=scope.Where(n=>n.ReadAtUtc==null);
        var total=await scope.CountAsync(ct);
        var slice=scope.OrderByDescending(n=>n.CreatedAtUtc).ThenBy(n=>n.Id).Skip((page-1)*size).Take(size);
        var rows=await (from n in slice
                        join a in db.Appointments.AsNoTracking() on n.AppointmentId equals a.Id
                        join e in db.AppointmentEvents.AsNoTracking() on n.AppointmentEventId equals e.Id
                        join c in db.Centers.AsNoTracking() on a.CenterId equals c.Id
                        join s in db.Specialties.AsNoTracking() on a.SpecialtyCode equals s.Code
                        join p in db.PatientProfiles.AsNoTracking() on a.PatientId equals p.PatientId into patients
                        from p in patients.DefaultIfEmpty()
                        orderby n.CreatedAtUtc descending,n.Id
                        select new{Notification=n,Appointment=a,EventState=e.ToState,Center=c,Specialty=s,
                            PatientName=p==null?null:p.GivenNames+" "+p.FamilyName+" "+p.SecondFamilyName})
                        .ToListAsync(ct);
        var notificaciones=rows.Select(row=>new{
            id=row.Notification.Id,tipo=row.Notification.Kind,profesionalId=row.Notification.ProfessionalId,
            citaId=row.Notification.AppointmentId,creadaEn=DemoClock.Local(row.Notification.CreatedAtUtc),
            leida=row.Notification.ReadAtUtc.HasValue,leidaEn=row.Notification.ReadAtUtc is DateTime read?(DateTimeOffset?)DemoClock.Local(read):null,
            estadoEvento=row.EventState,
            cita=new{pacienteId=row.Appointment.PatientId,pacienteNombreCompleto=row.PatientName,
                inicio=DemoClock.Local(row.Appointment.StartUtc),fin=DemoClock.Local(row.Appointment.EndUtc),estado=row.Appointment.State,
                boxId=row.Appointment.BoxId,centro=new{id=row.Center.Id,nombre=row.Center.Name},especialidad=Views.Specialty(row.Specialty)}
        }).ToArray();
        return Results.Ok(new{pagina=page,tamanoPagina=size,total,notificaciones});
    }

    private static async Task<IResult> ReadNotification(string id,MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        await Lock(db,"notification:"+id,ct);
        var n=await NotificationScope(db,user).SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(n is null) return Error(http,404,"NOTIFICACION_NO_ENCONTRADA","Notificacion no disponible.");
        if(n.ReadAtUtc is null)
        {
            var now=DateTime.UtcNow;
            n.ReadAtUtc=now.AddTicks(-(now.Ticks%10)); // PostgreSQL stores microseconds; first and replay match.
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return Results.Ok(new{id=n.Id,leida=true,leidaEn=DemoClock.Local(n.ReadAtUtc.Value)});
    }
}
