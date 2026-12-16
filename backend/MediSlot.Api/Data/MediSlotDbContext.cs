using Microsoft.EntityFrameworkCore;

namespace MediSlot.Api.Data;

public sealed class MediSlotDbContext(DbContextOptions<MediSlotDbContext> options) : DbContext(options)
{
    public DbSet<Specialty> Specialties => Set<Specialty>();
    public DbSet<ConsultationType> ConsultationTypes => Set<ConsultationType>();
    public DbSet<IdentifierType> IdentifierTypes => Set<IdentifierType>();
    public DbSet<Region> Regions => Set<Region>();
    public DbSet<Commune> Communes => Set<Commune>();
    public DbSet<Center> Centers => Set<Center>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<Professional> Professionals => Set<Professional>();
    public DbSet<Box> Boxes => Set<Box>();
    public DbSet<Appointment> Appointments => Set<Appointment>();
    public DbSet<WaitEntry> WaitEntries => Set<WaitEntry>();
    public DbSet<Attendance> AttendanceHistory => Set<Attendance>();
    public DbSet<DemoActor> Actors => Set<DemoActor>();
    public DbSet<SeedReceipt> SeedReceipts => Set<SeedReceipt>();
    public DbSet<Slot> Slots => Set<Slot>();
    public DbSet<Offer> Offers => Set<Offer>();
    public DbSet<OfferEvent> OfferEvents => Set<OfferEvent>();
    public DbSet<AppointmentEvent> AppointmentEvents => Set<AppointmentEvent>();
    public DbSet<OperationReceipt> OperationReceipts => Set<OperationReceipt>();
    public DbSet<Reminder> Reminders => Set<Reminder>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Specialty>().ToTable("Specialties").HasKey(x => x.Code);
        b.Entity<ConsultationType>().ToTable("ConsultationTypes").HasKey(x => x.Code);
        b.Entity<IdentifierType>().ToTable("IdentifierTypes").HasKey(x => x.Code);
        b.Entity<Region>().ToTable("Regions").HasKey(x => x.Code);
        b.Entity<Commune>().ToTable("Communes").HasKey(x => x.Code);
        b.Entity<Center>().ToTable("Centers").HasKey(x => x.Id);
        b.Entity<Center>().HasOne<Region>().WithMany().HasForeignKey(x => x.RegionCode);
        b.Entity<Center>().HasOne<Commune>().WithMany().HasForeignKey(x => x.CommuneCode);
        b.Entity<Patient>().ToTable("Patients").HasKey(x => x.Id);
        b.Entity<Patient>().HasOne<IdentifierType>().WithMany().HasForeignKey(x => x.IdentifierTypeCode);
        b.Entity<Professional>().ToTable("Professionals").HasKey(x => x.Id);
        b.Entity<Professional>().HasOne<Center>().WithMany().HasForeignKey(x => x.CenterId);
        b.Entity<Professional>().HasOne<Specialty>().WithMany().HasForeignKey(x => x.SpecialtyCode);
        b.Entity<Box>().ToTable("Boxes").HasKey(x => new { x.CenterId, x.Id });
        b.Entity<Box>().HasOne<Center>().WithMany().HasForeignKey(x => x.CenterId);
        b.Entity<Appointment>().ToTable("Appointments").HasKey(x => x.Id);
        b.Entity<Appointment>().Property(x => x.Version).IsConcurrencyToken();
        b.Entity<Appointment>().HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId);
        b.Entity<Appointment>().HasOne<Center>().WithMany().HasForeignKey(x => x.CenterId);
        b.Entity<Appointment>().HasOne<Professional>().WithMany().HasForeignKey(x => x.ProfessionalId);
        b.Entity<Appointment>().HasOne<Box>().WithMany().HasForeignKey(x => new { x.CenterId, x.BoxId });
        b.Entity<Appointment>().HasOne<Specialty>().WithMany().HasForeignKey(x => x.SpecialtyCode);
        b.Entity<Appointment>().HasOne<ConsultationType>().WithMany().HasForeignKey(x => x.ConsultationTypeCode);
        b.Entity<Appointment>().HasOne<IdentifierType>().WithMany().HasForeignKey(x => x.IdentifierTypeCode);
        b.Entity<WaitEntry>().ToTable("WaitEntries").HasKey(x => new { x.PatientId, x.CenterId, x.SpecialtyCode });
        b.Entity<WaitEntry>().HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId);
        b.Entity<WaitEntry>().HasOne<Center>().WithMany().HasForeignKey(x => x.CenterId);
        b.Entity<WaitEntry>().HasOne<Specialty>().WithMany().HasForeignKey(x => x.SpecialtyCode);
        b.Entity<WaitEntry>().HasOne<IdentifierType>().WithMany().HasForeignKey(x => x.IdentifierTypeCode);
        b.Entity<Attendance>().ToTable("AttendanceHistory").HasKey(x => x.SourceRow);
        b.Entity<Attendance>().Property(x => x.SourceRow).ValueGeneratedNever();
        b.Entity<Attendance>().HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId);
        b.Entity<DemoActor>().ToTable("Actors").HasKey(x => x.Id);
        b.Entity<DemoActor>().HasOne<Center>().WithMany().HasForeignKey(x => x.CenterId);
        b.Entity<SeedReceipt>().ToTable("SeedReceipts").HasKey(x => x.Id);
        b.Entity<Slot>().ToTable("Slots").HasKey(x => x.Id);
        b.Entity<Slot>().HasIndex(x => x.OriginAppointmentId).IsUnique();
        b.Entity<Slot>().HasOne<Appointment>().WithMany().HasForeignKey(x => x.OriginAppointmentId);
        b.Entity<Slot>().HasOne<Appointment>().WithMany().HasForeignKey(x => x.RecoveredAppointmentId);
        b.Entity<Offer>().ToTable("Offers").HasKey(x => x.Id);
        b.Entity<Offer>().HasOne<Slot>().WithMany().HasForeignKey(x => x.SlotId);
        b.Entity<Offer>().HasOne<Patient>().WithMany().HasForeignKey(x => x.PatientId);
        b.Entity<Offer>().HasOne<DemoActor>().WithMany().HasForeignKey(x => x.ActorId);
        b.Entity<Offer>().HasOne<DemoActor>().WithMany().HasForeignKey(x => x.ResponseActorId);
        b.Entity<OfferEvent>().ToTable("OfferEvents").HasKey(x => x.Id);
        b.Entity<OfferEvent>().HasOne<Offer>().WithMany().HasForeignKey(x => x.OfferId);
        b.Entity<OfferEvent>().HasOne<DemoActor>().WithMany().HasForeignKey(x => x.ActorId);
        b.Entity<AppointmentEvent>().ToTable("AppointmentEvents").HasKey(x => x.Id);
        b.Entity<AppointmentEvent>().HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId);
        b.Entity<AppointmentEvent>().HasOne<DemoActor>().WithMany().HasForeignKey(x => x.ActorId);
        b.Entity<OperationReceipt>().ToTable("OperationReceipts").HasKey(x => new { x.Scope, x.Key });
        b.Entity<Reminder>().ToTable("Reminders").HasKey(x => x.AppointmentId);
        b.Entity<Reminder>().HasOne<Appointment>().WithMany().HasForeignKey(x => x.AppointmentId);
        b.Entity<Reminder>().HasOne<DemoActor>().WithMany().HasForeignKey(x => x.ActorId);
    }
}
