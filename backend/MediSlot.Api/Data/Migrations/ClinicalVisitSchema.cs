using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612180004_ClinicalVisitSchema")]
public sealed class ClinicalVisitSchema:Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        ALTER TABLE "Actors" DROP CONSTRAINT "Actors_Role_check";
        ALTER TABLE "Actors" ADD CONSTRAINT "Actors_Role_check" CHECK ("Role" IN ('secretaria','jefa','medico'));
        CREATE TABLE "ClinicalVisits" (
          "AppointmentId" text PRIMARY KEY REFERENCES "Appointments"("Id"),
          "ActorId" text NOT NULL REFERENCES "DemoUsers"("Id"),
          "ProfessionalId" text NOT NULL REFERENCES "Professionals"("Id"),
          "Reason" text NOT NULL CHECK (length("Reason") BETWEEN 1 AND 1000),
          "Findings" text NOT NULL CHECK (length("Findings") BETWEEN 1 AND 4000),
          "Outcome" text NOT NULL CHECK (length("Outcome") BETWEEN 1 AND 2000),
          "Observations" text CHECK (length("Observations") <= 2000),
          "RecordedAtUtc" timestamptz NOT NULL, "IdempotencyKey" text NOT NULL,
          "PayloadHash" text NOT NULL, "CorrelationId" text NOT NULL,
          "IsSynthetic" boolean NOT NULL CHECK ("IsSynthetic"));
        """);
    protected override void Down(MigrationBuilder m)=>throw new NotSupportedException("This demo migration records clinical visits and audit events; do not roll back by deleting records.");
}
