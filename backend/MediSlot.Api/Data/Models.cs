namespace MediSlot.Api.Data;

public sealed class Specialty { public string Code { get; set; } = ""; public string Value { get; set; } = ""; public string Alias { get; set; } = ""; }
public sealed class ConsultationType { public string Code { get; set; } = ""; public string Value { get; set; } = ""; }
public sealed class IdentifierType { public string Code { get; set; } = ""; public string Value { get; set; } = ""; }
public sealed class Region { public string Code { get; set; } = ""; public string Value { get; set; } = ""; }
public sealed class Commune { public string Code { get; set; } = ""; public string Value { get; set; } = ""; }
public sealed class Center
{
    public string Id { get; set; } = ""; public string Name { get; set; } = ""; public string DeisCode { get; set; } = "";
    public string RegionCode { get; set; } = ""; public string CommuneCode { get; set; } = "";
}
public sealed class Patient { public string Id { get; set; } = ""; public string? IdentifierTypeCode { get; set; } }
public sealed class Professional { public string Id { get; set; } = ""; public string CenterId { get; set; } = ""; public string SpecialtyCode { get; set; } = ""; }
public sealed class Box { public string CenterId { get; set; } = ""; public string Id { get; set; } = ""; }
public sealed class Appointment
{
    public string Id { get; set; } = "";
    public string PatientId { get; set; } = ""; public string CenterId { get; set; } = ""; public string ProfessionalId { get; set; } = "";
    public string BoxId { get; set; } = ""; public string SpecialtyCode { get; set; } = ""; public string SpecialtySourceLabel { get; set; } = "";
    public string ConsultationTypeCode { get; set; } = ""; public string IdentifierTypeCode { get; set; } = "";
    public DateTime StartUtc { get; set; } public DateTime EndUtc { get; set; } public string State { get; set; } = "";
    public int Version { get; set; } = 1;
}
public sealed class WaitEntry
{
    public string PatientId { get; set; } = ""; public string CenterId { get; set; } = ""; public string SpecialtyCode { get; set; } = "";
    public string SpecialtySourceLabel { get; set; } = ""; public string IdentifierTypeCode { get; set; } = "";
    public string Priority { get; set; } = ""; public DateOnly EntryDate { get; set; } public bool Active { get; set; } = true;
}
public sealed class Attendance
{
    // Source row is stable across repeated imports, including identical rows.
    public int SourceRow { get; set; } public string PatientId { get; set; } = ""; public DateOnly Date { get; set; } public string FinalState { get; set; } = "";
}
public sealed class DemoActor { public string Id { get; set; } = ""; public string Name { get; set; } = ""; public string Role { get; set; } = ""; public string CenterId { get; set; } = ""; }
public sealed class SeedReceipt { public string Id { get; set; } = ""; public string Digest { get; set; } = ""; public DateTime ImportedAtUtc { get; set; } }
public sealed class Slot
{
    public string Id { get; set; } = ""; public string OriginAppointmentId { get; set; } = ""; public string State { get; set; } = "";
    public DateTime ReleasedAtUtc { get; set; } public string? RecoveredAppointmentId { get; set; }
}
public sealed class Offer
{
    public string Id { get; set; } = ""; public string SlotId { get; set; } = ""; public string PatientId { get; set; } = "";
    public string ActorId { get; set; } = ""; public DateTime CreatedAtUtc { get; set; }
    // Closing status is a projection; append-only OfferEvent contains the authoritative response audit.
    public string? Response { get; set; } public DateTime? RespondedAtUtc { get; set; } public string? ResponseActorId { get; set; }
}
public sealed class OfferEvent
{
    public string Id { get; set; } = ""; public string OfferId { get; set; } = ""; public string ActorId { get; set; } = "";
    public string Kind { get; set; } = ""; public DateTime OccurredAtUtc { get; set; }
}
public sealed class AppointmentEvent
{
    public string Id { get; set; } = ""; public string AppointmentId { get; set; } = ""; public string ActorId { get; set; } = "";
    public string FromState { get; set; } = ""; public string ToState { get; set; } = ""; public DateTime OccurredAtUtc { get; set; } public string CorrelationId { get; set; } = "";
}
public sealed class OperationReceipt
{
    public string Scope { get; set; } = ""; public string Key { get; set; } = ""; public string PayloadHash { get; set; } = ""; public string ResultJson { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; }
}
public sealed class Reminder
{
    public string AppointmentId { get; set; } = ""; public string ActorId { get; set; } = ""; public string Result { get; set; } = ""; public DateTime RecordedAtUtc { get; set; }
}
