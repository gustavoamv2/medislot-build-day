using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612160001_InitialSchema")]
public sealed class InitialSchema : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE EXTENSION IF NOT EXISTS btree_gist;
        CREATE TABLE "Specialties" ("Code" text PRIMARY KEY, "Value" text NOT NULL, "Alias" text NOT NULL);
        CREATE TABLE "ConsultationTypes" ("Code" text PRIMARY KEY, "Value" text NOT NULL);
        CREATE TABLE "IdentifierTypes" ("Code" text PRIMARY KEY, "Value" text NOT NULL);
        CREATE TABLE "Regions" ("Code" text PRIMARY KEY, "Value" text NOT NULL);
        CREATE TABLE "Communes" ("Code" text PRIMARY KEY, "Value" text NOT NULL);
        CREATE TABLE "Centers" ("Id" text PRIMARY KEY, "Name" text NOT NULL, "DeisCode" text NOT NULL UNIQUE,
          "RegionCode" text NOT NULL REFERENCES "Regions"("Code"), "CommuneCode" text NOT NULL REFERENCES "Communes"("Code"));
        CREATE TABLE "Patients" ("Id" text PRIMARY KEY, "IdentifierTypeCode" text REFERENCES "IdentifierTypes"("Code"));
        CREATE TABLE "Professionals" ("Id" text PRIMARY KEY, "CenterId" text NOT NULL REFERENCES "Centers"("Id"),
          "SpecialtyCode" text NOT NULL REFERENCES "Specialties"("Code"), UNIQUE ("Id","CenterId","SpecialtyCode"));
        CREATE TABLE "Boxes" ("CenterId" text NOT NULL REFERENCES "Centers"("Id"), "Id" text NOT NULL, PRIMARY KEY ("CenterId","Id"));
        CREATE TABLE "Appointments" ("Id" text PRIMARY KEY, "PatientId" text NOT NULL REFERENCES "Patients"("Id"),
          "CenterId" text NOT NULL REFERENCES "Centers"("Id"), "ProfessionalId" text NOT NULL REFERENCES "Professionals"("Id"),
          "BoxId" text NOT NULL, "SpecialtyCode" text NOT NULL REFERENCES "Specialties"("Code"),
          "SpecialtySourceLabel" text NOT NULL, "ConsultationTypeCode" text NOT NULL REFERENCES "ConsultationTypes"("Code"),
          "IdentifierTypeCode" text NOT NULL REFERENCES "IdentifierTypes"("Code"),
          "StartUtc" timestamptz NOT NULL, "EndUtc" timestamptz NOT NULL,
          "State" text NOT NULL CHECK ("State" IN ('agendada','confirmada','llego','atendida','cancelada','no_asistio')),
          "Version" integer NOT NULL CHECK ("Version" >= 1), CHECK ("EndUtc" > "StartUtc"),
          FOREIGN KEY ("CenterId","BoxId") REFERENCES "Boxes"("CenterId","Id"),
          FOREIGN KEY ("ProfessionalId","CenterId","SpecialtyCode") REFERENCES "Professionals"("Id","CenterId","SpecialtyCode"));
        ALTER TABLE "Appointments" ADD CONSTRAINT no_box_overlap EXCLUDE USING gist
          ("CenterId" WITH =, "BoxId" WITH =, tstzrange("StartUtc","EndUtc",'[)') WITH &&)
          WHERE ("State" NOT IN ('cancelada','no_asistio'));
        ALTER TABLE "Appointments" ADD CONSTRAINT no_patient_overlap EXCLUDE USING gist
          ("PatientId" WITH =, tstzrange("StartUtc","EndUtc",'[)') WITH &&)
          WHERE ("State" NOT IN ('cancelada','no_asistio'));
        CREATE TABLE "WaitEntries" ("PatientId" text NOT NULL REFERENCES "Patients"("Id"),
          "CenterId" text NOT NULL REFERENCES "Centers"("Id"), "SpecialtyCode" text NOT NULL REFERENCES "Specialties"("Code"),
          "SpecialtySourceLabel" text NOT NULL, "IdentifierTypeCode" text NOT NULL REFERENCES "IdentifierTypes"("Code"),
          "Priority" text NOT NULL CHECK ("Priority" IN ('Alta','Media','Baja')), "EntryDate" date NOT NULL, "Active" boolean NOT NULL,
          PRIMARY KEY ("PatientId","CenterId","SpecialtyCode"));
        CREATE TABLE "AttendanceHistory" ("SourceRow" integer PRIMARY KEY, "PatientId" text NOT NULL REFERENCES "Patients"("Id"),
          "Date" date NOT NULL, "FinalState" text NOT NULL CHECK ("FinalState" IN ('asistio','no_asistio','cancelada')));
        CREATE INDEX attendance_patient_date ON "AttendanceHistory" ("PatientId","Date");
        CREATE TABLE "Actors" ("Id" text PRIMARY KEY, "Name" text NOT NULL, "Role" text NOT NULL CHECK ("Role" IN ('secretaria','jefa')),
          "CenterId" text NOT NULL REFERENCES "Centers"("Id"));
        CREATE TABLE "SeedReceipts" ("Id" text PRIMARY KEY, "Digest" text NOT NULL, "ImportedAtUtc" timestamptz NOT NULL);
        CREATE TABLE "Slots" ("Id" text PRIMARY KEY, "OriginAppointmentId" text NOT NULL UNIQUE REFERENCES "Appointments"("Id"),
          "State" text NOT NULL CHECK ("State" IN ('libre','ofrecido','recuperado','perdido')),
          "ReleasedAtUtc" timestamptz NOT NULL, "RecoveredAppointmentId" text UNIQUE REFERENCES "Appointments"("Id"),
          CHECK (("State" = 'recuperado') = ("RecoveredAppointmentId" IS NOT NULL)));
        CREATE TABLE "Offers" ("Id" text PRIMARY KEY, "SlotId" text NOT NULL REFERENCES "Slots"("Id"),
          "PatientId" text NOT NULL REFERENCES "Patients"("Id"), "ActorId" text NOT NULL REFERENCES "Actors"("Id"),
          "CreatedAtUtc" timestamptz NOT NULL, "Response" text CHECK ("Response" IN ('acepto','rechazo','no_contesto')),
          "RespondedAtUtc" timestamptz, "ResponseActorId" text REFERENCES "Actors"("Id"),
          CHECK (("Response" IS NULL AND "RespondedAtUtc" IS NULL AND "ResponseActorId" IS NULL) OR
                 ("Response" IS NOT NULL AND "RespondedAtUtc" IS NOT NULL AND "ResponseActorId" IS NOT NULL)),
          UNIQUE ("SlotId","PatientId"));
        CREATE UNIQUE INDEX one_pending_offer ON "Offers" ("SlotId") WHERE "Response" IS NULL;
        CREATE TABLE "OfferEvents" ("Id" text PRIMARY KEY, "OfferId" text NOT NULL REFERENCES "Offers"("Id"),
          "ActorId" text NOT NULL REFERENCES "Actors"("Id"), "Kind" text NOT NULL CHECK ("Kind" IN ('creada','acepto','rechazo','no_contesto')),
          "OccurredAtUtc" timestamptz NOT NULL);
        CREATE TABLE "AppointmentEvents" ("Id" text PRIMARY KEY, "AppointmentId" text NOT NULL REFERENCES "Appointments"("Id"),
          "ActorId" text NOT NULL REFERENCES "Actors"("Id"), "FromState" text NOT NULL, "ToState" text NOT NULL,
          "OccurredAtUtc" timestamptz NOT NULL, "CorrelationId" text NOT NULL);
        CREATE TABLE "OperationReceipts" ("Scope" text NOT NULL, "Key" text NOT NULL, "PayloadHash" text NOT NULL,
          "ResultJson" text NOT NULL, "CreatedAtUtc" timestamptz NOT NULL, PRIMARY KEY ("Scope","Key"));
        CREATE TABLE "Reminders" ("AppointmentId" text PRIMARY KEY REFERENCES "Appointments"("Id"),
          "ActorId" text NOT NULL REFERENCES "Actors"("Id"), "Result" text NOT NULL CHECK ("Result" IN ('contesto','no_contesto')),
          "RecordedAtUtc" timestamptz NOT NULL);
        """);

    protected override void Down(MigrationBuilder m) => m.Sql("""
        DROP TABLE "Reminders", "OperationReceipts", "AppointmentEvents", "OfferEvents", "Offers", "Slots",
          "SeedReceipts", "Actors", "AttendanceHistory", "WaitEntries", "Appointments", "Boxes", "Professionals",
          "Patients", "Centers", "Communes", "Regions", "IdentifierTypes", "ConsultationTypes", "Specialties";
        """);
}
