using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;
using System.Text.Json.Serialization;

namespace MediSlot.Api.Api;

public sealed record SpecialtyDto(string Codigo,string Valor,string Alias);
public sealed record RiskDto(bool Riesgo,int Conteo,DateOnly[] Fechas);
public sealed record PacienteIdentidadDto(string PacienteId,string? Nombres,string? ApellidoPaterno,string? ApellidoMaterno,string? NombreCompleto,int? Edad);
public sealed record ProfesionalIdentidadDto(string ProfesionalId,string? NombreCompleto);
public sealed record ProfesionalCatalogoDto(string Id,string CentroId,string EspecialidadCodigo,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] string? NombreCompleto=null);
public sealed record ActorIdentidadDto(string UsuarioId,string? NombreCompleto,string? Rol);
public sealed record OrigenCitaDto(string Tipo,DateTimeOffset? CreadaEn,ActorIdentidadDto? CreadaPor);
public sealed record EventoCitaDto(string Id,string Desde,string Hacia,DateTimeOffset OcurridaEn,ActorIdentidadDto Actor,string CorrelationId);
public sealed record CitaDto(string Id,DateTimeOffset Inicio,DateTimeOffset Fin,string PacienteId,string ProfesionalId,string BoxId,
    string CentroId,SpecialtyDto Especialidad,string TipoConsultaCodigo,string TipoIdentificador,string Estado,
    RiskDto RiesgoInasistencia,string[] AccionesPermitidas,int Version,string? CupoId,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] PacienteIdentidadDto? Paciente=null,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] ProfesionalIdentidadDto? Profesional=null,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] OrigenCitaDto? Origen=null,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] EventoCitaDto[]? HistorialEstados=null);
public sealed record OfertaDto(string Id,string CupoId,string PacienteId,string ActorId,DateTimeOffset CreadaEn,
    string? Respuesta,DateTimeOffset? RespondidaEn,string? ActorRespuestaId,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] PacienteIdentidadDto? Paciente=null,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] ActorIdentidadDto? Actor=null,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] ActorIdentidadDto? ActorRespuesta=null);
public sealed record CupoDto(string Id,string CitaOrigenId,DateTimeOffset Inicio,DateTimeOffset Fin,string CentroId,
    SpecialtyDto Especialidad,string ProfesionalId,string BoxId,string EstadoGestion,DateTimeOffset LiberadoEn,
    OfertaDto? OfertaPendiente,string? CitaRecuperadaId,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] ActorIdentidadDto? LiberadoPor=null);
public sealed record CandidatoDto(string PacienteId,string Prioridad,DateOnly FechaIngreso,string CentroId,string Motivo,
    [property:JsonIgnore(Condition=JsonIgnoreCondition.WhenWritingNull)] PacienteIdentidadDto? Paciente=null);
public sealed record ExcluidoDto(string PacienteId,string CodigoExclusion,string Detalle);
public sealed record CandidatosDto(CandidatoDto? Recomendado,CandidatoDto[] Siguientes,ExcluidoDto[] Excluidos);

public sealed class Views(MediSlotDbContext db,DemoClock clock,IHttpContextAccessor accessor)
{
    public static SpecialtyDto Specialty(Specialty s) => new(s.Code,s.Value,s.Alias);
    private DemoUser? User => accessor.HttpContext is HttpContext http?DemoAuth.Current(http):null;
    private bool Enriched => User?.Role is "secretaria" or "medico";
    internal static PacienteIdentidadDto Identity(string id,PatientProfile? p,DateOnly reference)
    {
        if(p is null) return new(id,null,null,null,null,null);
        var age=reference.Year-p.BirthDate.Year;
        if(reference<p.BirthDate.AddYears(age)) age--;
        return new(id,p.GivenNames,p.FamilyName,p.SecondFamilyName,$"{p.GivenNames} {p.FamilyName} {p.SecondFamilyName}",age);
    }
    internal static ProfesionalIdentidadDto ProfessionalIdentity(string id,ProfessionalProfile? p)=>new(id,p is null?null:$"{p.GivenNames} {p.FamilyName} {p.SecondFamilyName}");
    internal static ActorIdentidadDto ActorIdentity(DemoUser user)=>new(user.Id,user.Name,user.Role);
    // Resolve persisted technical IDs in bulk. Prefer the clinical identity; the
    // legacy actor catalog is an evidenced fallback, never an invented person.
    internal async Task<Dictionary<string,ActorIdentidadDto>> ActorIdentities(IEnumerable<string?> source,CancellationToken ct)
    {
        var ids=source.OfType<string>().Distinct(StringComparer.Ordinal).ToArray();
        if(ids.Length==0||User is null) return new();
        var users=await db.DemoUsers.AsNoTracking().Where(u=>ids.Contains(u.Id)).ToListAsync(ct);
        var result=users.ToDictionary(u=>u.Id,ActorIdentity,StringComparer.Ordinal);
        var missing=ids.Where(id=>!result.ContainsKey(id)).ToArray();
        var legacy=await db.Actors.AsNoTracking().Where(a=>missing.Contains(a.Id)).ToListAsync(ct);
        foreach(var a in legacy) result[a.Id]=new(a.Id,a.Name,a.Role=="jefa"?"jefatura":a.Role);
        return result;
    }
    internal static ActorIdentidadDto ResolveActor(string id,Dictionary<string,ActorIdentidadDto> identities)=>
        identities.GetValueOrDefault(id)??new(id,null,null);
    internal async Task<Dictionary<string,PacienteIdentidadDto>> PatientIdentities(IEnumerable<string> source,DateTime now,CancellationToken ct)
    {
        if(!Enriched) return new();
        var ids=source.Distinct().ToArray();
        var profiles=await db.PatientProfiles.AsNoTracking().Where(p=>ids.Contains(p.PatientId)).ToDictionaryAsync(p=>p.PatientId,ct);
        return ids.ToDictionary(id=>id,id=>Identity(id,profiles.GetValueOrDefault(id),DemoClock.LocalDate(now)));
    }
    public static OfertaDto Offer(Offer o) => new(o.Id,o.SlotId,o.PatientId,o.ActorId,DemoClock.Local(o.CreatedAtUtc),
        o.Response,o.RespondedAtUtc is DateTime d ? DemoClock.Local(d) : null,o.ResponseActorId);
    public async Task<OfertaDto[]> Offers(IEnumerable<Offer> source,CancellationToken ct)
    {
        var offers=source.ToArray();
        var identities=await PatientIdentities(offers.Select(o=>o.PatientId),clock.UtcNow,ct);
        var actors=await ActorIdentities(offers.SelectMany(o=>new[]{o.ActorId,o.ResponseActorId}),ct);
        return offers.Select(o=>Offer(o) with {Paciente=identities.GetValueOrDefault(o.PatientId),
            Actor=User is null?null:ResolveActor(o.ActorId,actors),
            ActorRespuesta=User is null||o.ResponseActorId is null?null:ResolveActor(o.ResponseActorId,actors)}).ToArray();
    }
    public async Task<OfertaDto> OfferView(Offer o,CancellationToken ct)=>(await Offers([o],ct))[0];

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
        var identities=await PatientIdentities(app.Select(x=>x.PatientId),now,ct);
        var professionals=new Dictionary<string,ProfessionalProfile>();
        var origins=new Dictionary<string,OrigenCitaDto>();
        var histories=new Dictionary<string,EventoCitaDto[]>();
        if(Enriched)
        {
            var professionalIds=app.Select(x=>x.ProfessionalId).Distinct().ToArray();
            professionals=await db.ProfessionalProfiles.AsNoTracking().Where(p=>professionalIds.Contains(p.ProfessionalId)).ToDictionaryAsync(p=>p.ProfessionalId,ct);
            var recovered=slots.Where(s=>s.RecoveredAppointmentId!=null).Select(s=>s.RecoveredAppointmentId!).ToHashSet();
            var events=await db.AppointmentEvents.AsNoTracking().Where(e=>ids.Contains(e.AppointmentId)).ToListAsync(ct);
            var actors=await ActorIdentities(events.Select(e=>e.ActorId),ct);
            // A simulated business clock can repeat or rewind at restart. The
            // allowed state graph is acyclic, so use predecessor order first.
            static int Step(string from)=>from switch{"creada"=>0,"agendada"=>1,"confirmada"=>2,"llego"=>3,_=>4};
            var byAppointment=events.ToLookup(e=>e.AppointmentId);
            foreach(var a in app)
            {
                var history=byAppointment[a.Id].OrderBy(e=>Step(e.FromState)).ThenBy(e=>e.OccurredAtUtc).ThenBy(e=>e.Id,StringComparer.Ordinal).ToArray();
                var e=history.FirstOrDefault(e=>e.FromState=="creada");
                origins[a.Id]=new(recovered.Contains(a.Id)?"recuperada":SecondaryCenterDemo.IsFixtureAppointment(a.Id)?"simulada":"importada",e is null?null:DemoClock.Local(e.OccurredAtUtc),
                    e is null?null:ResolveActor(e.ActorId,actors));
                histories[a.Id]=history.Select(h=>new EventoCitaDto(h.Id,h.FromState,h.ToState,DemoClock.Local(h.OccurredAtUtc),ResolveActor(h.ActorId,actors),h.CorrelationId)).ToArray();
            }
        }
        return app.Select(x=>new CitaDto(x.Id,DemoClock.Local(x.StartUtc),DemoClock.Local(x.EndUtc),x.PatientId,x.ProfessionalId,x.BoxId,x.CenterId,
            Specialty(specs[x.SpecialtyCode]),x.ConsultationTypeCode,x.IdentifierTypeCode,x.State,risks[x.PatientId],
            User?.Role=="medico"?[]:Policies.Actions(x.State).Where(a=>Policies.CanRecordStateOnDate(a,x.StartUtc,now)&&
                (User?.Role!="secretaria"||a!="atendida")).ToArray(),x.Version,slots.FirstOrDefault(s=>s.OriginAppointmentId==x.Id||s.RecoveredAppointmentId==x.Id)?.Id,
            identities.GetValueOrDefault(x.PatientId),Enriched?ProfessionalIdentity(x.ProfessionalId,professionals.GetValueOrDefault(x.ProfessionalId)):null,origins.GetValueOrDefault(x.Id),histories.GetValueOrDefault(x.Id))).ToArray();
    }
    public async Task<CupoDto> Slot(Slot s,DateTime now,CancellationToken ct)
    {
        var a=await db.Appointments.AsNoTracking().SingleAsync(x=>x.Id==s.OriginAppointmentId,ct);
        var spec=await db.Specialties.AsNoTracking().SingleAsync(x=>x.Code==a.SpecialtyCode,ct);
        var pending=await db.Offers.AsNoTracking().SingleOrDefaultAsync(x=>x.SlotId==s.Id&&x.Response==null,ct);
        // Expired offers retain the original response (null if never answered); no response is fabricated.
        var state=(s.State=="libre"||s.State=="ofrecido")&&a.StartUtc<=now ? "perdido":s.State;
        ActorIdentidadDto? releasedBy=null;
        if(User is not null)
        {
            var cancellation=await db.AppointmentEvents.AsNoTracking().Where(e=>e.AppointmentId==a.Id&&e.ToState=="cancelada").OrderBy(e=>e.OccurredAtUtc).ThenBy(e=>e.Id).FirstOrDefaultAsync(ct);
            if(cancellation is not null) releasedBy=ResolveActor(cancellation.ActorId,await ActorIdentities([cancellation.ActorId],ct));
        }
        return new(s.Id,a.Id,DemoClock.Local(a.StartUtc),DemoClock.Local(a.EndUtc),a.CenterId,Specialty(spec),
            a.ProfessionalId,a.BoxId,state,DemoClock.Local(s.ReleasedAtUtc),pending is null||state=="perdido"?null:await OfferView(pending,ct),s.RecoveredAppointmentId,releasedBy);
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
            else if(conflict!=null) excluded.Add(new(entry.PatientId,"CONFLICTO_HORARIO",User is not null&&conflict.CenterId!=origin.CenterId?
                "Tiene otra cita en ese horario.":$"Tiene la cita {conflict.Id} a las {DemoClock.Local(conflict.StartUtc):HH:mm}."));
            else candidates.Add(new(entry.PatientId,entry.Priority,entry.EntryDate,entry.CenterId,$"Prioridad {entry.Priority}, en espera desde {entry.EntryDate:dd-MM-yyyy}; mismo centro y especialidad, sin conflicto horario."));
        }
        var identities=await PatientIdentities(candidates.Select(c=>c.PacienteId),now,ct);
        var detailed=candidates.Select(c=>c with {Paciente=identities.GetValueOrDefault(c.PacienteId)}).ToArray();
        return new(detailed.FirstOrDefault(),detailed.Skip(1).ToArray(),excluded.ToArray());
    }
}
