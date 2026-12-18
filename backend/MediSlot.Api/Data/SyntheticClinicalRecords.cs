using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Data;

internal static class SyntheticClinicalRecords
{
    // No clinical conclusion is derived from AttendanceHistory. This small fixture is separate,
    // stable, explicitly simulated and never used to authorize access to a patient.
    private static readonly string[] Focus = ["PAC-022","PAC-014","PAC-052","PAC-060","PAC-061"];
    internal static async Task EnsureAsync(MediSlotDbContext db,CancellationToken ct)
    {
        // Select fixtures from the imported baseline only, not new recovered appointments.
        var patients=await db.Patients.AsNoTracking().Select(p=>p.Id).ToListAsync(ct);
        var appointments=await db.Appointments.AsNoTracking().Where(a=>!a.Id.StartsWith("CIT-R-")).OrderBy(a=>a.Id).ToListAsync(ct);
        var wait=await db.WaitEntries.AsNoTracking().OrderBy(w=>w.SpecialtyCode).ToListAsync(ct);
        var professionals=await db.Professionals.AsNoTracking().OrderBy(p=>p.Id).ToListAsync(ct);
        var existing=(await db.ClinicalEncounters.AsNoTracking().Select(e=>e.Id).ToListAsync(ct)).ToHashSet();
        var observations=(await db.ClinicalObservations.AsNoTracking().Select(e=>e.Id).ToListAsync(ct)).ToHashSet();
        var ids=Focus.Concat(appointments.Select(a=>a.PatientId)).Where(patients.Contains).Distinct().Take(10).ToArray();
        var date=new DateOnly(2026,10,15);
        foreach(var id in ids)
        {
            var appointment=appointments.FirstOrDefault(a=>a.PatientId==id);
            var waiting=wait.FirstOrDefault(w=>w.PatientId==id&&w.CenterId=="CEN-01");
            var professional=professionals.FirstOrDefault(p=>p.Id==appointment?.ProfessionalId)
                ??professionals.FirstOrDefault(p=>p.SpecialtyCode==waiting?.SpecialtyCode&&p.CenterId==waiting?.CenterId);
            if(professional is null) continue;
            var encounterId="DEMO-ENC-"+id;
            if(!existing.Contains(encounterId)) db.ClinicalEncounters.Add(new(){Id=encounterId,PatientId=id,ProfessionalId=professional.Id,
                SpecialtyCode=professional.SpecialtyCode,Date=date,Summary="Atención ficticia de seguimiento ambulatorio. Se registró revisión de antecedentes y motivo de consulta referido. Sin indicaciones terapéuticas.",IsSynthetic=true});
            void Add(string suffix,string kind,string description,string? value=null,string? unit=null)
            {
                var key="DEMO-OBS-"+id+"-"+suffix;
                if(!observations.Contains(key)) db.ClinicalObservations.Add(new(){Id=key,PatientId=id,Kind=kind,Description=description,Date=date,Value=value,Unit=unit,IsSynthetic=true});
            }
            Add("01","antecedente","Antecedente de control ambulatorio consignado en el ejemplo simulado.");
            if(id is "PAC-014" or "PAC-052")
            {
                Add("02","alergia","Alergia a penicilina declarada en el ejemplo ficticio.");
                Add("03","medicamento","Tratamiento crónico referido; nombre y dosis no documentados en la simulación.");
            }
            Add("04","resultado","Hematocrito (valor ficticio)","42","%");
        }
        await db.SaveChangesAsync(ct);
    }
}
