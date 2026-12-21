using MediSlot.Api.Data;
using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Api;

public static partial class Endpoints
{
    private static async Task<IResult> SearchAppointments(string q,string? centroId,string? profesionalId,string? estado,
        DateOnly? fechaDesde,DateOnly? fechaHasta,int? pagina,int? tamanoPagina,
        MediSlotDbContext db,HttpContext http,CancellationToken ct)
    {
        var user=DemoAuth.Current(http)!;
        var center=DemoAuth.EffectiveCenter(http)!;
        if((centroId!=null && centroId!=center) ||
           (user.Role=="medico" && profesionalId!=null && profesionalId!=user.ProfessionalId))
            return Error(http,403,"ACCESO_DENEGADO","Agenda fuera de tu ámbito.");
        var page=pagina??1;
        var size=tamanoPagina??20;
        if(page<1 || size is <1 or >100 || (long)(page-1)*size>int.MaxValue)
            return Error(http,400,"PAGINA_INVALIDA","Página desde 1 y tamaño entre 1 y 100.");
        if(estado!=null && !Policies.IsKnownState(estado))
            return Error(http,400,"ESTADO_INVALIDO","El estado de cita no existe.");
        if(fechaDesde>fechaHasta || fechaHasta==DateOnly.MaxValue || fechaDesde==DateOnly.MaxValue)
            return Error(http,400,"FECHA_INVALIDA","Intervalo de fechas inválido.");
        if(q.Length>120 || !q.Any(char.IsLetterOrDigit) || q.Contains('\0'))
            return Error(http,400,"BUSQUEDA_INVALIDA","Ingresa un nombre o código PAC de hasta 120 caracteres.");
        var term=string.Join(" ",q.Split((char[]?)null,StringSplitOptions.RemoveEmptyEntries)).Normalize();

        var scope=db.Appointments.AsNoTracking().Where(a=>a.CenterId==center);
        if(user.Role=="medico") scope=scope.Where(a=>a.ProfessionalId==user.ProfessionalId);
        if(profesionalId!=null) scope=scope.Where(a=>a.ProfessionalId==profesionalId);
        if(estado!=null) scope=scope.Where(a=>a.State==estado);
        if(fechaDesde is DateOnly from)
        {
            var start=DemoClock.StartOfDayUtc(from);
            scope=scope.Where(a=>a.StartUtc>=start);
        }
        if(fechaHasta is DateOnly through)
        {
            var end=DemoClock.StartOfDayUtc(through.AddDays(1));
            scope=scope.Where(a=>a.StartUtc<end);
        }

        var matches=from a in scope
                    join p in db.PatientProfiles on a.PatientId equals p.PatientId into patients
                    from p in patients.DefaultIfEmpty()
                    let name=p==null?null:p.GivenNames+" "+p.FamilyName+" "+p.SecondFamilyName
                    where MediSlotDbContext.Fold(a.PatientId).Contains(MediSlotDbContext.Fold(term))
                       || (name!=null && MediSlotDbContext.Fold(name).Contains(MediSlotDbContext.Fold(term)))
                    select new {a.Id,a.PatientId,name,a.StartUtc,a.EndUtc,a.State,a.ProfessionalId,a.SpecialtyCode,a.CenterId};
        var total=await matches.CountAsync(ct);
        var slice=matches.OrderBy(a=>a.StartUtc).ThenBy(a=>a.Id).Skip((page-1)*size).Take(size);
        var citas=await (from a in slice
                         join s in db.Specialties on a.SpecialtyCode equals s.Code
                         join c in db.Centers on a.CenterId equals c.Id
                         join d in db.ProfessionalProfiles on a.ProfessionalId equals d.ProfessionalId into doctors
                         from d in doctors.DefaultIfEmpty()
                         orderby a.StartUtc,a.Id
                         select new {
                             a.Id,pacienteId=a.PatientId,pacienteNombreCompleto=a.name,
                             inicio=DemoClock.Local(a.StartUtc),fin=DemoClock.Local(a.EndUtc),estado=a.State,
                             profesional=new ProfesionalIdentidadDto(a.ProfessionalId,d==null?null:d.GivenNames+" "+d.FamilyName+" "+d.SecondFamilyName),
                             especialidad=Views.Specialty(s),centro=new {c.Id,nombre=c.Name}
                         }).ToListAsync(ct);
        return Results.Ok(new {pagina=page,tamanoPagina=size,total,citas});
    }
}
