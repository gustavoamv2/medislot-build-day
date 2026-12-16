using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public sealed record SpecialtyDto(string Codigo,string Valor,string Alias);
public sealed record RiskDto(bool Riesgo,int Conteo,DateOnly[] Fechas);
public sealed record CitaDto(string Id,DateTimeOffset Inicio,DateTimeOffset Fin,string PacienteId,string ProfesionalId,string BoxId,
    string CentroId,SpecialtyDto Especialidad,string TipoConsultaCodigo,string TipoIdentificador,string Estado,
    RiskDto RiesgoInasistencia,string[] AccionesPermitidas,int Version,string? CupoId);
public sealed record OfertaDto(string Id,string CupoId,string PacienteId,string ActorId,DateTimeOffset CreadaEn,
    string? Respuesta,DateTimeOffset? RespondidaEn,string? ActorRespuestaId);
public sealed record CupoDto(string Id,string CitaOrigenId,DateTimeOffset Inicio,DateTimeOffset Fin,string CentroId,
    SpecialtyDto Especialidad,string ProfesionalId,string BoxId,string EstadoGestion,DateTimeOffset LiberadoEn,
    OfertaDto? OfertaPendiente,string? CitaRecuperadaId);
public sealed record CandidatoDto(string PacienteId,string Prioridad,DateOnly FechaIngreso,string CentroId,string Motivo);
public sealed record ExcluidoDto(string PacienteId,string CodigoExclusion,string Detalle);
public sealed record CandidatosDto(CandidatoDto? Recomendado,CandidatoDto[] Siguientes,ExcluidoDto[] Excluidos);

public sealed class Views(MediSlotDbContext db,DemoClock clock)
{
    public static SpecialtyDto Specialty(Specialty s) => new(s.Code,s.Value,s.Alias);
    public static OfertaDto Offer(Offer o) => new(o.Id,o.SlotId,o.PatientId,o.ActorId,DemoClock.Local(o.CreatedAtUtc),
        o.Response,o.RespondedAtUtc is DateTime d ? DemoClock.Local(d) : null,o.ResponseActorId);

    public async Task<Dictionary<string,RiskDto>> Risks(IEnumerable<string> ids,DateTime now,CancellationToken ct)
    {
        var patients=ids.Distinct().ToArray();
        var reference=DemoClock.LocalDate(now);
        var first=reference.AddDays(-90);
        var history=await db.AttendanceHistory.AsNoTracking()
            .Where(x=>patients.Contains(x.PatientId)&&x.FinalState=="no_asistio"&&x.Date>=first&&x.Date<=reference).ToListAsync(ct);
        // The supplied history ends on 15-Dec. Include live agenda no-shows, since they are real state changes in the demo.
        var start=DemoClock.StartOfDayUtc(first);
        var live=await db.Appointments.AsNoTracking()
            .Where(x=>patients.Contains(x.PatientId)&&x.State=="no_asistio"&&x.StartUtc>=start&&x.StartUtc<=now).ToListAsync(ct);
        return patients.ToDictionary(id=>id,id=>{
            var dates=history.Where(x=>x.PatientId==id).Select(x=>x.Date)
                .Concat(live.Where(x=>x.PatientId==id).Select(x=>DemoClock.LocalDate(x.StartUtc))).OrderBy(x=>x).ToArray();
            return new RiskDto(dates.Length>=2,dates.Length,dates);
        });
    }

    public async Task<CitaDto[]> Appointments(IEnumerable<Appointment> source,DateTime now,CancellationToken ct)
    {
        var app=source.ToArray();
        var ids=app.Select(x=>x.Id).ToArray();
        var specs=await db.Specialties.AsNoTracking().ToDictionaryAsync(x=>x.Code,ct);
        var slots=await db.Slots.AsNoTracking().Where(x=>ids.Contains(x.OriginAppointmentId)|| (x.RecoveredAppointmentId!=null&&ids.Contains(x.RecoveredAppointmentId))).ToListAsync(ct);
        var risks=await Risks(app.Select(x=>x.PatientId),now,ct);
        return app.Select(x=>new CitaDto(x.Id,DemoClock.Local(x.StartUtc),DemoClock.Local(x.EndUtc),x.PatientId,x.ProfessionalId,x.BoxId,x.CenterId,
            Specialty(specs[x.SpecialtyCode]),x.ConsultationTypeCode,x.IdentifierTypeCode,x.State,risks[x.PatientId],
            Policies.Actions(x.State),x.Version,slots.FirstOrDefault(s=>s.OriginAppointmentId==x.Id||s.RecoveredAppointmentId==x.Id)?.Id)).ToArray();
    }
    public async Task<CupoDto> Slot(Slot s,DateTime now,CancellationToken ct)
    {
        var a=await db.Appointments.AsNoTracking().SingleAsync(x=>x.Id==s.OriginAppointmentId,ct);
        var spec=await db.Specialties.AsNoTracking().SingleAsync(x=>x.Code==a.SpecialtyCode,ct);
        var pending=await db.Offers.AsNoTracking().SingleOrDefaultAsync(x=>x.SlotId==s.Id&&x.Response==null,ct);
        // Expired offers retain the original response (null if never answered); no response is fabricated.
        var state=(s.State=="libre"||s.State=="ofrecido")&&a.StartUtc<=now ? "perdido":s.State;
        return new(s.Id,a.Id,DemoClock.Local(a.StartUtc),DemoClock.Local(a.EndUtc),a.CenterId,Specialty(spec),
            a.ProfessionalId,a.BoxId,state,DemoClock.Local(s.ReleasedAtUtc),pending is null||state=="perdido"?null:Offer(pending),s.RecoveredAppointmentId);
    }
    public async Task<CandidatosDto> Candidates(Slot slot,DateTime now,CancellationToken ct)
    {
        var origin=await db.Appointments.AsNoTracking().SingleAsync(x=>x.Id==slot.OriginAppointmentId,ct);
        if (slot.State is "recuperado" or "perdido" || origin.StartUtc<=now) return new(null,[],[]);
        var entries=await db.WaitEntries.AsNoTracking().Where(x=>x.SpecialtyCode==origin.SpecialtyCode).ToListAsync(ct);
        var offers=await db.Offers.AsNoTracking().Where(x=>x.SlotId==slot.Id).ToListAsync(ct);
        // Include a pending offer as current recommended. Only previously answered offers are excluded.
        var answered=offers.Where(x=>x.Response!=null).Select(x=>x.PatientId).ToHashSet();
        var conflicts=await db.Appointments.AsNoTracking().Where(x=>x.State!="cancelada"&&x.State!="no_asistio"&&
            x.StartUtc<origin.EndUtc&&origin.StartUtc<x.EndUtc).ToListAsync(ct);
        var candidates=new List<CandidatoDto>(); var excluded=new List<ExcluidoDto>();
        foreach(var entry in entries.OrderBy(x=>Policies.PriorityRank(x.Priority)).ThenBy(x=>x.EntryDate).ThenBy(x=>x.PatientId,StringComparer.Ordinal))
        {
            var conflict=conflicts.FirstOrDefault(x=>x.PatientId==entry.PatientId);
            if(entry.CenterId!=origin.CenterId) excluded.Add(new(entry.PatientId,"CENTRO_DISTINTO","La lista de espera corresponde a otro centro."));
            else if(!entry.Active) excluded.Add(new(entry.PatientId,"LISTA_ESPERA_INACTIVA","La entrada de espera ya fue resuelta."));
            else if(answered.Contains(entry.PatientId)) excluded.Add(new(entry.PatientId,"YA_OFERTADO","Ya respondió una oferta para este cupo."));
            else if(conflict!=null) excluded.Add(new(entry.PatientId,"CONFLICTO_HORARIO",$"Tiene la cita {conflict.Id} a las {DemoClock.Local(conflict.StartUtc):HH:mm}."));
            else candidates.Add(new(entry.PatientId,entry.Priority,entry.EntryDate,entry.CenterId,$"Prioridad {entry.Priority}, en espera desde {entry.EntryDate:dd-MM-yyyy}; mismo centro y especialidad, sin conflicto horario."));
        }
        return new(candidates.FirstOrDefault(),candidates.Skip(1).ToArray(),excluded.ToArray());
    }
}
