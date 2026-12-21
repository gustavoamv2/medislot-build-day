using MediSlot.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Data;

// Supplemental, entirely fictitious demo fixtures. The challenge CSV files and
// their receipt are untouched. A separate receipt prevents any reseeding after
// normal operations, including recovery and arrival, or on service restart.
internal static class SecondaryCenterDemo
{
    internal const string CenterId="CEN-02";
    private const string ReceiptId="clinical-secondary-center-v1";
    internal static bool IsFixtureAppointment(string id)=>id.StartsWith("CIT-DEMO-C02-",StringComparison.Ordinal);

    internal static async Task EnsureAsync(MediSlotDbContext db,CancellationToken ct)
    {
        if(await db.SeedReceipts.AnyAsync(r=>r.Id==ReceiptId,ct)) return;
        if(!await db.Centers.AnyAsync(c=>c.Id==CenterId,ct))
            throw new InvalidOperationException("The source second center is missing.");
        var doctors=new[]{(Id:"PROF-09",Code:"3",Label:"Cardiología",Box:"B1"),
                          (Id:"PROF-10",Code:"30",Label:"Medicina interna",Box:"B2")};
        db.Professionals.AddRange(doctors.Select(d=>new Professional{Id=d.Id,CenterId=CenterId,SpecialtyCode=d.Code}));
        db.Boxes.AddRange(doctors.Select(d=>new Box{Id=d.Box,CenterId=CenterId}));
        // Reserved fixture IDs, distinct from the original source records.
        db.Patients.AddRange(Enumerable.Range(901,14).Select(n=>new Patient{Id=$"PAC-{n}",IdentifierTypeCode="7"}));
        var number=0;
        foreach(var day in new[]{16,17,18})
        foreach(var d in doctors)
        foreach(var hour in new[]{14,15})
        {
            number++;
            var start=DemoClock.StartOfDayUtc(new DateOnly(2026,12,day)).AddHours(hour);
            db.Appointments.Add(new(){Id=$"CIT-DEMO-C02-{number:D3}",PatientId=$"PAC-{900+number}",CenterId=CenterId,
                ProfessionalId=d.Id,BoxId=d.Box,SpecialtyCode=d.Code,SpecialtySourceLabel=d.Label,
                ConsultationTypeCode="2",IdentifierTypeCode="7",StartUtc=start,EndUtc=start.AddMinutes(30),
                State=hour==14?"confirmada":"agendada",Version=1});
        }
        // Preserve the existing CEN-02 waiting entries from the CSV. These two
        // additional low-priority candidates demonstrate distinct center data.
        for(var i=0;i<doctors.Length;i++)
        {
            var d=doctors[i];
            db.WaitEntries.Add(new(){PatientId=$"PAC-{913+i}",CenterId=CenterId,SpecialtyCode=d.Code,
                SpecialtySourceLabel=d.Label,IdentifierTypeCode="7",Priority="Baja",EntryDate=new DateOnly(2026,12,1),Active=true});
        }
        db.SeedReceipts.Add(new(){Id=ReceiptId,Digest="synthetic-fixtures-v1",ImportedAtUtc=DateTime.UtcNow});
        await db.SaveChangesAsync(ct);
    }
}
