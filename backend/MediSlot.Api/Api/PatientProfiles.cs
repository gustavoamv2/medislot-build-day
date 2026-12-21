using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    public static void MapPatientProfiles(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/pacientes/{id}/resumen",PatientSummary);
        app.MapGet("/api/pacientes/{id}/asistencias",PatientAttendance);
        app.MapGet("/api/pacientes/{id}/ficha",ClinicalRecordView);
    }

    // Scope uses existing operational records, not synthetic clinical data or caller-supplied role/center.
    internal static async Task<bool> HasPatientAccess(string id,DemoUser user,MediSlotDbContext db,CancellationToken ct,string[]? centerScope=null)
    {
        var centers=user.Role=="secretaria"&&centerScope!=null?centerScope:new[]{user.CenterId};
        var appointments=db.Appointments.AsNoTracking().Where(a=>a.PatientId==id&&centers.Contains(a.CenterId));
        if(user.Role=="secretaria")
            return await appointments.AnyAsync(ct)||await db.WaitEntries.AsNoTracking().AnyAsync(w=>w.PatientId==id&&centers.Contains(w.CenterId),ct);
        if(user.Role=="medico")
            return await appointments.AnyAsync(a=>a.ProfessionalId==user.ProfessionalId&&a.State!="cancelada"&&a.State!="no_asistio",ct);
        return false;
    }

    private static string[] AdministrativeCenters(HttpContext http)=>http.Request.Query.ContainsKey("centroId")?
        [DemoAuth.EffectiveCenter(http)!]:DemoAuth.AuthorizedCenters(http);

    private static async Task<IResult> PatientSummary(string id,MediSlotDbContext db,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        if(!await HasPatientAccess(id,user,db,ct,AdministrativeCenters(http))) return Error(http,403,"ACCESO_DENEGADO","Paciente fuera del ámbito de atención autorizado.");
        var patient=await db.Patients.AsNoTracking().SingleOrDefaultAsync(p=>p.Id==id,ct);
        if(patient is null) return Error(http,404,"PACIENTE_NO_ENCONTRADO","Paciente inexistente.");
        var p=await db.PatientProfiles.AsNoTracking().SingleOrDefaultAsync(p=>p.PatientId==id,ct);
        var identity=Views.Identity(id,p,DemoClock.LocalDate(clock.UtcNow));
        return Results.Ok(new {identity.PacienteId,identity.Nombres,identity.ApellidoPaterno,identity.ApellidoMaterno,identity.NombreCompleto,identity.Edad,
            fechaNacimiento=p?.BirthDate,identificadorFicha=id,tipoIdentificadorCodigo=patient.IdentifierTypeCode,
            contacto=p is null?null:new{telefono=p.Phone,correo=p.Email,preferencia=(string?)null},comuna=p?.Commune,prevision=p?.Coverage,datosFicticios=true});
    }

    private static async Task<IResult> PatientAttendance(string id,MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        if(!await HasPatientAccess(id,user,db,ct,AdministrativeCenters(http))) return Error(http,403,"ACCESO_DENEGADO","Paciente fuera del ámbito de atención autorizado.");
        var rows=await db.AttendanceHistory.AsNoTracking().Where(a=>a.PatientId==id).OrderByDescending(a=>a.Date).ThenBy(a=>a.SourceRow)
            .Select(a=>new{fecha=a.Date,estado=a.FinalState,fuente="original"}).ToListAsync(ct);
        return Results.Ok(new{pacienteId=id,asistencias=rows});
    }

    private static async Task<IResult> ClinicalRecordView(string id,MediSlotDbContext db,DemoClock clock,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        var allowed=user.Role=="medico"&&await HasPatientAccess(id,user,db,ct);
        if(!allowed)
        {
            // Record only a syntactically bounded patient code, not arbitrary request content.
            await AuditClinicalAccess(user.Id,id,"denegado",db,http,ct);
            return Error(http,403,"ACCESO_DENEGADO","Ficha clínica fuera de tu ámbito asistencial.");
        }
        var profile=await db.PatientProfiles.AsNoTracking().SingleOrDefaultAsync(p=>p.PatientId==id,ct);
        var encounters=await db.ClinicalEncounters.AsNoTracking().Where(e=>e.PatientId==id&&e.IsSynthetic).OrderByDescending(e=>e.Date).ToListAsync(ct);
        var observations=await db.ClinicalObservations.AsNoTracking().Where(e=>e.PatientId==id&&e.IsSynthetic).OrderByDescending(e=>e.Date).ToListAsync(ct);
        var profIds=encounters.Select(e=>e.ProfessionalId).Distinct().ToArray();
        var profs=await db.ProfessionalProfiles.AsNoTracking().Where(p=>profIds.Contains(p.ProfessionalId)).ToDictionaryAsync(p=>p.ProfessionalId,ct);
        var specIds=encounters.Select(e=>e.SpecialtyCode).Distinct().ToArray();
        var specs=await db.Specialties.AsNoTracking().Where(s=>specIds.Contains(s.Code)).ToDictionaryAsync(s=>s.Code,s=>s.Value,ct);
        var identity=Views.Identity(id,profile,DemoClock.LocalDate(clock.UtcNow));
        var atenciones=encounters.Select(e=>new{id=e.Id,fecha=e.Date,profesionalNombre=Views.ProfessionalIdentity(e.ProfessionalId,profs.GetValueOrDefault(e.ProfessionalId)).NombreCompleto,
            especialidad=specs.GetValueOrDefault(e.SpecialtyCode),resumen=e.Summary,fuente="simulada"}).ToArray();
        object[] Observations(string kind)=>observations.Where(o=>o.Kind==kind).Select(o=>(object)new{descripcion=o.Description,fecha=o.Date,fuente="simulada"}).ToArray();
        var visits=await (from v in db.ClinicalVisits.AsNoTracking()
                         join a in db.Appointments.AsNoTracking() on v.AppointmentId equals a.Id
                         join s in db.Specialties.AsNoTracking() on a.SpecialtyCode equals s.Code
                         join u in db.DemoUsers.AsNoTracking() on v.ActorId equals u.Id
                         where a.PatientId==id&&a.CenterId==user.CenterId&&v.IsSynthetic
                         orderby v.RecordedAtUtc descending select new{Visit=v,Name=u.Name,Specialty=s}).ToListAsync(ct);
        var result=new {paciente=identity,datosFicticios=true,resumen=encounters.FirstOrDefault()?.Summary,
            antecedentes=Observations("antecedente"),alergias=Observations("alergia"),medicamentosRegistrados=Observations("medicamento"),atenciones,
            resultados=observations.Where(o=>o.Kind=="resultado").Select(o=>new{nombre=o.Description,valor=o.Value,unidad=o.Unit,fecha=o.Date,fuente="simulada"}).ToArray(),
            visitasRegistradas=visits.Select(v=>VisitDto(v.Visit,v.Name,Views.Specialty(v.Specialty))).ToArray()};
        await AuditClinicalAccess(user.Id,id,"permitido",db,http,ct);
        return Results.Ok(result);
    }

    private static async Task AuditClinicalAccess(string actorId,string patientId,string result,MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var safeId=patientId.Length<=32&&patientId.StartsWith("PAC-")&&patientId.Skip(4).All(char.IsAsciiDigit)?patientId:"codigo-invalido";
        db.ClinicalAccessEvents.Add(new(){Id=Guid.NewGuid().ToString("N"),ActorId=actorId,PatientId=safeId,Resource="ficha",Result=result,
            OccurredAtUtc=DateTime.UtcNow,CorrelationId=http.TraceIdentifier});
        await db.SaveChangesAsync(ct);
    }
}
