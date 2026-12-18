namespace MediSlot.Api.Data;

// Immutable final note for a demonstration visit. Existing synthetic historical encounters are separate.
public sealed class ClinicalVisit
{
    public string AppointmentId { get; set; } = "";
    public string ActorId { get; set; } = "";
    public string ProfessionalId { get; set; } = "";
    public string Reason { get; set; } = "";
    public string Findings { get; set; } = "";
    public string Outcome { get; set; } = "";
    public string? Observations { get; set; }
    public DateTime RecordedAtUtc { get; set; }
    public string IdempotencyKey { get; set; } = "";
    public string PayloadHash { get; set; } = "";
    public string CorrelationId { get; set; } = "";
    public bool IsSynthetic { get; set; } = true;
}
