using System.Text;
using System.Text.Json;
using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    public sealed record StartOfferRequest(string PacienteId);
    public sealed record RespondOfferRequest(string Respuesta);

    public static IEndpointRouteBuilder MapOffers(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/cupos/{id}/ofertas",StartOffer);
        app.MapPost("/api/ofertas/{id}/respuesta",RespondOffer);
        app.MapGet("/api/ofertas",GlobalOffers);
        return app;
    }
    private static async Task<IResult> GlobalOffers(DateOnly desde,DateOnly hasta,string centroId,MediSlotDbContext db,Views views,HttpContext http,CancellationToken ct)
    {
        if(desde>hasta) return Error(http,400,"PERIODO_INVALIDO","La fecha inicial debe ser anterior o igual a la final.");
        if(!await db.Centers.AnyAsync(x=>x.Id==centroId,ct)) return Error(http,404,"CENTRO_NO_ENCONTRADO","Centro inexistente.");
        var start=DemoClock.StartOfDayUtc(desde);var end=DemoClock.StartOfDayUtc(hasta.AddDays(1));
        var list=await (from o in db.Offers.AsNoTracking() join s in db.Slots.AsNoTracking() on o.SlotId equals s.Id
            join a in db.Appointments.AsNoTracking() on s.OriginAppointmentId equals a.Id
            where a.CenterId==centroId&&o.CreatedAtUtc>=start&&o.CreatedAtUtc<end
            orderby o.CreatedAtUtc,o.Id select o).ToListAsync(ct);
        return Results.Ok(await views.Offers(list,ct));
    }

    private static async Task<IResult> StartOffer(string id,StartOfferRequest request,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var actor=await Actor(db,http,ct);
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(actor is null||string.IsNullOrWhiteSpace(key)) return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Se requiere actor demo e Idempotency-Key.");
        if(actor.Role!="secretaria") return Error(http,409,"ACTOR_NO_PERMITIDO","Solo una secretaria puede ofrecer cupos.");
        if(string.IsNullOrWhiteSpace(request.PacienteId)) return Error(http,400,"ENTRADA_INVALIDA","Paciente obligatorio.");
        var scope=$"start-offer:{id}:{actor.Id}"; var hash=Hash(request);
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        await Lock(db,"operation:"+scope+":"+key,ct);
        var receipt=await db.OperationReceipts.FindAsync([scope,key],ct);
        if(receipt is not null) return receipt.PayloadHash==hash?Replay(receipt):Error(http,409,"IDEMPOTENCIA_CONFLICTO","La clave se usó con otro contenido.");
        await Lock(db,"slot:"+id,ct);
        var slot=await db.Slots.SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(slot is null) return Error(http,404,"CUPO_NO_ENCONTRADO","Cupo inexistente.");
        var origin=await db.Appointments.AsNoTracking().SingleAsync(x=>x.Id==slot.OriginAppointmentId,ct);
        if(origin.CenterId!=actor.CenterId) return Error(http,409,"CENTRO_DISTINTO","El centro no corresponde al actor.");
        var now=clock.UtcNow;
        if(slot.State=="recuperado") return Error(http,409,"CUPO_YA_ASIGNADO","Cupo recuperado.");
        if(slot.State=="perdido"||origin.StartUtc<=now)
        {
            slot.State="perdido";await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);
            return Error(http,409,"CUPO_VENCIDO","La hora del cupo ya llegó.");
        }
        if(await db.Offers.AnyAsync(x=>x.SlotId==id&&x.Response==null,ct))
            return Error(http,409,"OFERTA_PENDIENTE_EXISTE","Ya existe una oferta pendiente.");
        var ranking=await views.Candidates(slot,now,ct);
        if(ranking.Recomendado?.PacienteId!=request.PacienteId)
            return Error(http,409,"CANDIDATO_NO_ELEGIBLE","Debe ofrecerse al primer candidato elegible.");
        var offer=await CreateOffer(db,slot,request.PacienteId,actor.Id,now,ct);
        var json=JsonSerializer.Serialize(await views.OfferView(offer,ct),JsonOptions);
        db.OperationReceipts.Add(new(){Scope=scope,Key=key,PayloadHash=hash,ResultJson=json,CreatedAtUtc=now});
        try { await db.SaveChangesAsync(ct);await tx.CommitAsync(ct); }
        catch(DbUpdateException ex) when(IsConflicting(ex)) { await tx.RollbackAsync(ct);return Error(http,409,"OFERTA_PENDIENTE_EXISTE","Otro operador inició una oferta. Actualiza el cupo."); }
        return Results.Text(json,"application/json",Encoding.UTF8,200);
    }
    private static async Task<IResult> RespondOffer(string id,RespondOfferRequest request,MediSlotDbContext db,Views views,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var actor=await Actor(db,http,ct);
        var key=http.Request.Headers["Idempotency-Key"].ToString();
        if(actor is null||string.IsNullOrWhiteSpace(key)) return Error(http,400,"ACTOR_O_CLAVE_INVALIDOS","Se requiere actor demo e Idempotency-Key.");
        if(actor.Role!="secretaria") return Error(http,409,"ACTOR_NO_PERMITIDO","Solo una secretaria puede responder ofertas.");
        if(request.Respuesta is not ("acepto" or "rechazo" or "no_contesto"))
            return Error(http,400,"ENTRADA_INVALIDA","Respuesta de oferta inválida.");
        var scope=$"respond-offer:{id}:{actor.Id}";var hash=Hash(request);
        await using var tx=await db.Database.BeginTransactionAsync(ct);
        await Lock(db,"operation:"+scope+":"+key,ct);
        var receipt=await db.OperationReceipts.FindAsync([scope,key],ct);
        if(receipt is not null) return receipt.PayloadHash==hash?Replay(receipt):Error(http,409,"IDEMPOTENCIA_CONFLICTO","La clave se usó con otro contenido.");
        // Resolve slot untracked; then serialize all changes for that slot and re-read current state.
        var previous=await db.Offers.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id,ct);
        if(previous is null) return Error(http,404,"OFERTA_NO_ENCONTRADA","Oferta inexistente.");
        await Lock(db,"slot:"+previous.SlotId,ct);
        var offer=await db.Offers.SingleAsync(x=>x.Id==id,ct);
        var slot=await db.Slots.SingleAsync(x=>x.Id==offer.SlotId,ct);
        var origin=await db.Appointments.AsNoTracking().SingleAsync(x=>x.Id==slot.OriginAppointmentId,ct);
        if(origin.CenterId!=actor.CenterId) return Error(http,409,"CENTRO_DISTINTO","Centro de oferta distinto al actor.");
        if(slot.State=="recuperado") return Error(http,409,"CUPO_YA_ASIGNADO","El cupo ya fue recuperado.");
        if(offer.Response is not null || slot.State!="ofrecido") return Error(http,409,"OFERTA_CERRADA","La oferta ya no está pendiente.");
        var now=clock.UtcNow;
        if(origin.StartUtc<=now)
        {
            slot.State="perdido";await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);
            return Error(http,409,"CUPO_VENCIDO","La hora del cupo ya llegó.");
        }
        Appointment? replacement=null; Offer? next=null;
        try
        {
            if(request.Respuesta=="acepto")
            {
                // Global patient lock prevents an acceptance from racing on two different slots.
                await Lock(db,"patient:"+offer.PatientId,ct);
                var wait=await db.WaitEntries.SingleOrDefaultAsync(x=>x.PatientId==offer.PatientId&&x.CenterId==origin.CenterId&&x.SpecialtyCode==origin.SpecialtyCode,ct);
                if(wait is null||!wait.Active) return Error(http,409,"CANDIDATO_NO_ELEGIBLE","La entrada de espera no está activa.");
                var conflict=await db.Appointments.AnyAsync(x=>x.State!="cancelada"&&x.State!="no_asistio"&&
                    x.StartUtc<origin.EndUtc&&origin.StartUtc<x.EndUtc&&
                    (x.PatientId==offer.PatientId||(x.CenterId==origin.CenterId&&x.BoxId==origin.BoxId)),ct);
                if(conflict) return Error(http,409,"CONFLICTO_HORARIO","El paciente o el box dejó de estar disponible.");
                replacement=new Appointment{Id="CIT-R-"+origin.Id,PatientId=offer.PatientId,CenterId=origin.CenterId,
                    ProfessionalId=origin.ProfessionalId,BoxId=origin.BoxId,SpecialtyCode=origin.SpecialtyCode,
                    SpecialtySourceLabel=wait.SpecialtySourceLabel,ConsultationTypeCode=origin.ConsultationTypeCode,
                    IdentifierTypeCode=wait.IdentifierTypeCode,StartUtc=origin.StartUtc,EndUtc=origin.EndUtc,State="agendada",Version=1};
                db.Appointments.Add(replacement);
                wait.Active=false;slot.State="recuperado";slot.RecoveredAppointmentId=replacement.Id;
                var created=new AppointmentEvent{Id=Guid.NewGuid().ToString("N"),AppointmentId=replacement.Id,ActorId=actor.Id,FromState="creada",ToState="agendada",OccurredAtUtc=now,CorrelationId=http.TraceIdentifier};
                db.AppointmentEvents.Add(created);
                QueueDoctorNotification(db,replacement,created,"cita_recuperada");
            }
            offer.Response=request.Respuesta;offer.RespondedAtUtc=now;offer.ResponseActorId=actor.Id;
            db.OfferEvents.Add(new(){Id=Guid.NewGuid().ToString("N"),OfferId=offer.Id,ActorId=actor.Id,Kind=request.Respuesta,OccurredAtUtc=now});
            if(replacement is null) slot.State="libre";
            // Flush answered offer before opening a new pending one, so the partial unique index is respected.
            // Both changes remain part of the same transaction.
            await db.SaveChangesAsync(ct);
            if(replacement is null)
            {
                var candidate=(await views.Candidates(slot,now,ct)).Recomendado;
                if(candidate is not null) next=await CreateOffer(db,slot,candidate.PacienteId,actor.Id,now,ct);
                await db.SaveChangesAsync(ct);
            }
            var result=new {oferta=await views.OfferView(offer,ct),cupo=await views.Slot(slot,now,ct),siguienteOferta=next is null?null:await views.OfferView(next,ct),
                citaCreada=replacement is null?null:(await views.Appointments([replacement],now,ct))[0]};
            var json=JsonSerializer.Serialize(result,JsonOptions);
            db.OperationReceipts.Add(new(){Scope=scope,Key=key,PayloadHash=hash,ResultJson=json,CreatedAtUtc=now});
            await db.SaveChangesAsync(ct);await tx.CommitAsync(ct);
            return Results.Text(json,"application/json",Encoding.UTF8,200);
        }
        catch(DbUpdateException ex) when(IsConflicting(ex))
        {
            await tx.RollbackAsync(ct);
            return Error(http,409,"CONFLICTO_HORARIO","Otra operación modificó la disponibilidad. No se guardó ningún cambio.");
        }
    }

    private static bool IsConflicting(DbUpdateException ex) =>
        ex is DbUpdateConcurrencyException||ex.InnerException is PostgresException pg&&pg.SqlState is "23505" or "23P01";
    private static async Task<Offer> CreateOffer(MediSlotDbContext db,Slot slot,string patient,string actor,DateTime now,CancellationToken ct)
    {
        // Slot lock is held by callers; a per-slot ordinal keeps the history ordered even with a fixed demo clock.
        var ordinal=1+await db.Offers.CountAsync(x=>x.SlotId==slot.Id,ct);
        var o=new Offer{Id=$"OFE-{slot.Id}-{ordinal:D4}",SlotId=slot.Id,PatientId=patient,ActorId=actor,CreatedAtUtc=now};
        db.Offers.Add(o);
        db.OfferEvents.Add(new(){Id=Guid.NewGuid().ToString("N"),OfferId=o.Id,ActorId=actor,Kind="creada",OccurredAtUtc=now});
        slot.State="ofrecido";
        return o;
    }
}
