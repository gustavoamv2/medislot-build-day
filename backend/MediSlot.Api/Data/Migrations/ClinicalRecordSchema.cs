using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612180003_ClinicalRecordSchema")]
public sealed class ClinicalRecordSchema : Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        CREATE TABLE "ClinicalEncounters" (
          "Id" text PRIMARY KEY, "PatientId" text NOT NULL REFERENCES "Patients"("Id"),
          "ProfessionalId" text NOT NULL REFERENCES "Professionals"("Id"),
          "SpecialtyCode" text NOT NULL REFERENCES "Specialties"("Code"), "Date" date NOT NULL,
          "Summary" text NOT NULL, "IsSynthetic" boolean NOT NULL CHECK ("IsSynthetic"));
        CREATE INDEX clinical_encounter_patient ON "ClinicalEncounters" ("PatientId","Date");
        CREATE TABLE "ClinicalObservations" (
          "Id" text PRIMARY KEY, "PatientId" text NOT NULL REFERENCES "Patients"("Id"),
          "Kind" text NOT NULL CHECK ("Kind" IN ('antecedente','alergia','medicamento','resultado')),
          "Description" text NOT NULL, "Date" date NOT NULL,"Value" text,"Unit" text,
          "IsSynthetic" boolean NOT NULL CHECK ("IsSynthetic"));
        CREATE INDEX clinical_observation_patient ON "ClinicalObservations" ("PatientId","Date");
        CREATE TABLE "ClinicalAccessEvents" (
          "Id" text PRIMARY KEY, "ActorId" text NOT NULL REFERENCES "DemoUsers"("Id"),
          "PatientId" text NOT NULL, "Resource" text NOT NULL,
          "Result" text NOT NULL CHECK ("Result" IN ('permitido','denegado')),
          "OccurredAtUtc" timestamptz NOT NULL, "CorrelationId" text NOT NULL);
        """);
    protected override void Down(MigrationBuilder m)=>m.Sql("""
        DROP TABLE "ClinicalAccessEvents", "ClinicalObservations", "ClinicalEncounters";
        """);
}
