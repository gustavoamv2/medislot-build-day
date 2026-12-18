using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Data;

// Demo identities are independent of resettable operational data. Center/professional links
// are validated against the current catalog when a clinical demo starts.
public sealed class DemoUser
{
    public string Id { get; set; } = "";
    public string Login { get; set; } = "";
    public string Name { get; set; } = "";
    public string Role { get; set; } = "";
    public string CenterId { get; set; } = "";
    public string? ProfessionalId { get; set; }
    public string PasswordHash { get; set; } = "";
    public bool CanResetDemo { get; set; }
}

public sealed class DemoSession
{
    public string TokenHash { get; set; } = "";
    public string UserId { get; set; } = "";
    public DateTime ExpiresAtUtc { get; set; }
}

public static class DemoIdentitySeed
{
    public static async Task EnsureAsync(MediSlotDbContext db, IConfiguration config, CancellationToken ct = default)
    {
        var password = config["Auth:DemoPassword"];
        if (string.IsNullOrWhiteSpace(password) || password.Length < 12)
            throw new InvalidOperationException("Configure Auth__DemoPassword with a demo-only password of at least 12 characters.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(120260217);", ct);
        var users = new List<DemoUser>
        {
            new() { Id="SEC-DEMO-01", Login="secretaria.demo", Name="Daniela Montes Rojas", Role="secretaria", CenterId="CEN-01", CanResetDemo=true },
            new() { Id="SEC-DEMO-02", Login="secretaria2.demo", Name="Camila Soto Vega", Role="secretaria", CenterId="CEN-01" },
            new() { Id="JEF-DEMO-01", Login="jefatura.demo", Name="Jefatura de demostración", Role="jefatura", CenterId="CEN-01" }
        };
        var profs = await db.Professionals.AsNoTracking().OrderBy(p=>p.Id).ToListAsync(ct);
        var names = await db.ProfessionalProfiles.AsNoTracking().ToDictionaryAsync(p=>p.ProfessionalId, ct);
        foreach (var p in profs)
        {
            var n=names[p.Id];
            users.Add(new() { Id="MED-"+p.Id, Login=p.Id=="PROF-01"?"medico.demo":"medico."+p.Id.ToLowerInvariant()+".demo",
                Name=$"{n.GivenNames} {n.FamilyName} {n.SecondFamilyName}", Role="medico", CenterId=p.CenterId, ProfessionalId=p.Id });
        }
        var hasher = new PasswordHasher<DemoUser>();
        foreach(var u in users)
        {
            var existing = await db.DemoUsers.FindAsync([u.Id],ct);
            if(existing is null)
            {
                u.PasswordHash=hasher.HashPassword(u,password);
                db.DemoUsers.Add(u);
            }
            else if(hasher.VerifyHashedPassword(existing,existing.PasswordHash,password)==PasswordVerificationResult.Failed)
            {
                existing.PasswordHash=hasher.HashPassword(existing,password);
                await db.DemoSessions.Where(s=>s.UserId==u.Id).ExecuteDeleteAsync(ct);
            }
        }
        await db.DemoSessions.Where(s=>s.ExpiresAtUtc<=DateTime.UtcNow).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
