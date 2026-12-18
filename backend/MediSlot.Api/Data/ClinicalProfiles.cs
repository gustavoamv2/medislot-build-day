namespace MediSlot.Api.Data;

// Administrative enrichment only. Neither profile is a clinical record.
public sealed class PatientProfile
{
    public string PatientId { get; set; } = "";
    public string GivenNames { get; set; } = "";
    public string FamilyName { get; set; } = "";
    public string SecondFamilyName { get; set; } = "";
    public DateOnly BirthDate { get; set; }
    public string Email { get; set; } = "";
    public string? Phone { get; set; }
    public string? Commune { get; set; }
    public string? Coverage { get; set; }
    public bool IsSynthetic { get; set; } = true;
}

public sealed class ProfessionalProfile
{
    public string ProfessionalId { get; set; } = "";
    public string GivenNames { get; set; } = "";
    public string FamilyName { get; set; } = "";
    public string SecondFamilyName { get; set; } = "";
    public bool IsSynthetic { get; set; } = true;
}
