using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612210003_DoctorNotificationSchema")]
public sealed class DoctorNotificationSchema:Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        CREATE TABLE "DoctorNotifications" (
            "Id" text PRIMARY KEY,
            "AppointmentEventId" text NOT NULL REFERENCES "AppointmentEvents"("Id"),
            "AppointmentId" text NOT NULL REFERENCES "Appointments"("Id"),
            "ProfessionalId" text NOT NULL REFERENCES "Professionals"("Id"),
            "CenterId" text NOT NULL REFERENCES "Centers"("Id"),
            "Kind" text NOT NULL CHECK ("Kind" IN ('cita_creada','cita_recuperada','cita_reasignada','cita_actualizada','cita_cancelada')),
            "CreatedAtUtc" timestamptz NOT NULL,
            "ReadAtUtc" timestamptz,
            UNIQUE ("AppointmentEventId","ProfessionalId")
        );
        CREATE INDEX ix_doctor_notifications_recipient ON "DoctorNotifications" ("ProfessionalId","CenterId","CreatedAtUtc","Id");
        CREATE INDEX ix_doctor_notifications_unread ON "DoctorNotifications" ("ProfessionalId","CenterId") WHERE "ReadAtUtc" IS NULL;
        """);

    // Do not silently drop persisted read/delivery history in a rollback.
    protected override void Down(MigrationBuilder m)=>throw new NotSupportedException("Preserve recorded doctor notifications; use a forward migration.");
}
