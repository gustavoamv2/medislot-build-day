using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Data;

internal static class SyntheticProfiles
{
    // Stable artificial combinations; no external identity source and no routable contacts.
    private static readonly string[] GivenNames = ["Sofía", "María José", "Camila", "Isabel", "Valentina", "Daniela", "Fernanda", "Paula", "Gabriel", "Matías", "Diego", "Tomás", "Felipe", "Sebastián", "Javier", "Nicolás"];
    private static readonly string[] FamilyNames = ["Araya", "Rojas", "Muñoz", "Navarro", "Soto", "Vega", "Pizarro", "Fuentes", "Leiva", "Salinas", "Campos", "Silva", "Mena", "Vidal", "Tapia", "Lagos"];
    private static readonly string[] Communes = ["Providencia", "Ñuñoa", "Macul", "Santiago", "La Florida"];

    private static byte[] Key(string kind, string id) => SHA256.HashData(Encoding.UTF8.GetBytes($"medislot-demo-v1:{kind}:{id}"));

    internal static PatientProfile Patient(string id)
    {
        var h = Key("patient", id);
        return new PatientProfile
        {
            PatientId = id,
            GivenNames = GivenNames[h[0] % GivenNames.Length],
            FamilyName = FamilyNames[h[1] % FamilyNames.Length],
            SecondFamilyName = FamilyNames[h[2] % FamilyNames.Length],
            BirthDate = new DateOnly(1938 + h[3] % 70, 1 + h[4] % 12, 1 + h[5] % 28),
            Email = $"{id.ToLowerInvariant()}@example.invalid",
            Phone = null,
            Commune = Communes[h[6] % Communes.Length],
            Coverage = null,
            IsSynthetic = true
        };
    }

    internal static ProfessionalProfile Professional(string id)
    {
        var h = Key("professional", id);
        return new ProfessionalProfile
        {
            ProfessionalId = id,
            GivenNames = GivenNames[h[0] % GivenNames.Length],
            FamilyName = FamilyNames[h[1] % FamilyNames.Length],
            SecondFamilyName = FamilyNames[h[2] % FamilyNames.Length],
            IsSynthetic = true
        };
    }

    // Called inside the existing seed transaction and advisory lock, including upgrades and demo reset.
    internal static async Task EnsureAsync(MediSlotDbContext db, CancellationToken ct)
    {
        var patients = await db.Patients.AsNoTracking().Select(x => x.Id).ToListAsync(ct);
        var patientProfiles = (await db.PatientProfiles.AsNoTracking().Select(x => x.PatientId).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        db.PatientProfiles.AddRange(patients.Where(id => !patientProfiles.Contains(id)).Select(Patient));

        var professionals = await db.Professionals.AsNoTracking().Select(x => x.Id).ToListAsync(ct);
        var professionalProfiles = (await db.ProfessionalProfiles.AsNoTracking().Select(x => x.ProfessionalId).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        db.ProfessionalProfiles.AddRange(professionals.Where(id => !professionalProfiles.Contains(id)).Select(Professional));
        await db.SaveChangesAsync(ct);
    }
}
