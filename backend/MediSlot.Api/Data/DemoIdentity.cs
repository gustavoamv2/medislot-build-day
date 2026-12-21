using System.Text;
using System.Text.RegularExpressions;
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

public sealed class SecretaryCenterGrant
{
    public string UserId { get; set; } = "";
    public string CenterId { get; set; } = "";
}

public static class DemoIdentitySeed
{
    private static string Slug(string value)
    {
        var folded=Regex.Replace(value.Normalize(NormalizationForm.FormD),@"\p{M}+","").ToLowerInvariant();
        return Regex.Replace(folded,@"[^a-z0-9]+",".").Trim('.');
    }

    private static string DoctorLogin(ProfessionalProfile profile)
    {
        var first=Slug(profile.GivenNames.Split(' ',StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()??"");
        var last=Slug(profile.FamilyName);
        if(first.Length==0||last.Length==0)
            throw new InvalidOperationException("Missing demo doctor name for "+profile.ProfessionalId);
        return $"medico.{first}.{last}";
    }

    private static string LegacyDoctorLogin(string professionalId)=>
        professionalId=="PROF-01"?"medico.demo":"medico."+professionalId.ToLowerInvariant()+".demo";

    // Old demo/E2E aliases resolve to the same identity, never another account.
    internal static string? LegacyProfessionalId(string login)
    {
        if(login=="medico.demo") return "PROF-01";
        const string prefix="medico.";
        const string suffix=".demo";
        if(!login.StartsWith(prefix,StringComparison.Ordinal)||!login.EndsWith(suffix,StringComparison.Ordinal)||
           login.Length<=prefix.Length+suffix.Length) return null;
        var prof=login.Substring(prefix.Length,login.Length-prefix.Length-suffix.Length).ToUpperInvariant();
        return Regex.IsMatch(prof,@"^PROF-[0-9]+$")&&LegacyDoctorLogin(prof)==login?prof:null;
    }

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
        var existingUsers=await db.DemoUsers.ToDictionaryAsync(u=>u.Id,ct);
        var reserved=new HashSet<string>(users.Select(u=>u.Login),StringComparer.Ordinal);
        var doctorLogins=new Dictionary<string,string>(StringComparer.Ordinal);
        // Reserve already migrated named logins before allocating new names, so a
        // future namesake cannot rename an existing doctor. Resolve collisions by PROF.
        foreach(var p in profs)
        {
            var basis=DoctorLogin(names[p.Id]);
            var disambiguated=basis+"."+p.Id.ToLowerInvariant();
            if(existingUsers.TryGetValue("MED-"+p.Id,out var current)&&
                (current.Login==basis||current.Login==disambiguated))
            {
                if(!reserved.Add(current.Login)) throw new InvalidOperationException("Duplicate doctor login.");
                doctorLogins[p.Id]=current.Login;
            }
        }
        foreach (var p in profs)
        {
            var n=names[p.Id];
            if(!doctorLogins.TryGetValue(p.Id,out var login))
            {
                login=DoctorLogin(n);
                if(!reserved.Add(login))
                {
                    login+="."+p.Id.ToLowerInvariant();
                    if(!reserved.Add(login)) throw new InvalidOperationException("Duplicate doctor login.");
                }
            }
            users.Add(new() { Id="MED-"+p.Id, Login=login,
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
            else
            {
                if(existing.Role!=u.Role || existing.CenterId!=u.CenterId ||
                    existing.ProfessionalId!=u.ProfessionalId || existing.CanResetDemo!=u.CanResetDemo)
                    throw new InvalidOperationException("Demo identity does not match its authorised role, professional or center: "+u.Id);
                if(existing.Login!=u.Login)
                {
                    // Upgrade only the known technical names on the same MED-PROF
                    // identity; preserve its password hash, sessions and audit references.
                    if(u.ProfessionalId is null||existing.Login!=LegacyDoctorLogin(u.ProfessionalId))
                        throw new InvalidOperationException("Unexpected existing login for "+u.Id);
                    existing.Login=u.Login;
                }
                if(hasher.VerifyHashedPassword(existing,existing.PasswordHash,password)==PasswordVerificationResult.Failed)
                {
                    existing.PasswordHash=hasher.HashPassword(existing,password);
                    await db.DemoSessions.Where(s=>s.UserId==u.Id).ExecuteDeleteAsync(ct);
                }
            }
        }
        await db.DemoSessions.Where(s=>s.ExpiresAtUtc<=DateTime.UtcNow).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        // The demo administrator explicitly grants Daniela access to the second center.
        // Other secretaries and physicians remain restricted to their own center.
        if(await db.Centers.AnyAsync(c=>c.Id==SecondaryCenterDemo.CenterId,ct) &&
            !await db.SecretaryCenterGrants.AnyAsync(g=>g.UserId=="SEC-DEMO-01"&&g.CenterId==SecondaryCenterDemo.CenterId,ct))
        {
            db.SecretaryCenterGrants.Add(new(){UserId="SEC-DEMO-01",CenterId=SecondaryCenterDemo.CenterId});
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
    }
}
