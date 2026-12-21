namespace MediSlot.Api.Data;

// Delivery metadata uses actual UTC; the related appointment and audit event keep the business clock.
public sealed class DoctorNotification
{
    public string Id { get; set; } = "";
    public string AppointmentEventId { get; set; } = "";
    public string AppointmentId { get; set; } = "";
    public string ProfessionalId { get; set; } = "";
    public string CenterId { get; set; } = "";
    public string Kind { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ReadAtUtc { get; set; }
}
