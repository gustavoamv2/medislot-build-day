using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612180002_DemoIdentitySchema")]
public sealed class DemoIdentitySchema : Migration
{
    protected override void Up(MigrationBuilder m) => m.Sql("""
        CREATE TABLE "DemoUsers" (
          "Id" text PRIMARY KEY, "Login" text NOT NULL UNIQUE, "Name" text NOT NULL,
          "Role" text NOT NULL CHECK ("Role" IN ('secretaria','medico','jefatura')),
          "CenterId" text NOT NULL, "ProfessionalId" text, "PasswordHash" text NOT NULL,
          "CanResetDemo" boolean NOT NULL,
          CHECK (("Role" = 'medico') = ("ProfessionalId" IS NOT NULL)));
        CREATE TABLE "DemoSessions" (
          "TokenHash" text PRIMARY KEY, "UserId" text NOT NULL REFERENCES "DemoUsers"("Id") ON DELETE CASCADE,
          "ExpiresAtUtc" timestamptz NOT NULL);
        CREATE INDEX demo_session_user ON "DemoSessions" ("UserId");
        CREATE INDEX demo_session_expiry ON "DemoSessions" ("ExpiresAtUtc");
        """);
    protected override void Down(MigrationBuilder m) => m.Sql("""
        DROP TABLE "DemoSessions", "DemoUsers";
        """);
}
