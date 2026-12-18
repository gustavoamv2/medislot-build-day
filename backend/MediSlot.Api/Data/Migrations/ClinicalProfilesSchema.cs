using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612180001_ClinicalProfilesSchema")]
public sealed class ClinicalProfilesSchema : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE "PatientProfiles" (
          "PatientId" text PRIMARY KEY REFERENCES "Patients"("Id"),
          "GivenNames" text NOT NULL, "FamilyName" text NOT NULL, "SecondFamilyName" text NOT NULL,
          "BirthDate" date NOT NULL, "Email" text NOT NULL, "Phone" text, "Commune" text, "Coverage" text,
          "IsSynthetic" boolean NOT NULL CHECK ("IsSynthetic"));
        CREATE TABLE "ProfessionalProfiles" (
          "ProfessionalId" text PRIMARY KEY REFERENCES "Professionals"("Id"),
          "GivenNames" text NOT NULL, "FamilyName" text NOT NULL, "SecondFamilyName" text NOT NULL,
          "IsSynthetic" boolean NOT NULL CHECK ("IsSynthetic"));
        """);

    protected override void Down(MigrationBuilder m) => m.Sql("""
        DROP TABLE "ProfessionalProfiles", "PatientProfiles";
        """);
}
