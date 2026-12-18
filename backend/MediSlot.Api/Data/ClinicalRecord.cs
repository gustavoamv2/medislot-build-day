namespace MediSlot.Api.Data;

public sealed class ClinicalEncounter
{
    public string Id { get; set; } = "";
    public string PatientId { get; set; } = "";
    public string ProfessionalId { get; set; } = "";
    public string SpecialtyCode { get; set; } = "";
    public DateOnly Date { get; set; }
    public string Summary { get; set; } = "";
    public bool IsSynthetic { get; set; } = true;
}

public sealed class ClinicalObservation
{
    public string Id { get; set; } = "";
    public string PatientId { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Description { get; set; } = "";
    public DateOnly Date { get; set; }
    public string? Value { get; set; }
    public string? Unit { get; set; }
    public bool IsSynthetic { get; set; } = true;
}

// This record stores access metadata, never clinical content. It survives isolated scenario resets.
public sealed class ClinicalAccessEvent
{
    public string Id { get; set; } = "";
    public string ActorId { get; set; } = "";
    public string PatientId { get; set; } = "";
    public string Resource { get; set; } = "";
    public string Result { get; set; } = "";
    public DateTime OccurredAtUtc { get; set; }
    public string CorrelationId { get; set; } = "";
}
