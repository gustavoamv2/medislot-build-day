using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612210004_SecretaryCenterGrantSchema")]
public sealed class SecretaryCenterGrantSchema:Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        CREATE TABLE "SecretaryCenterGrants" (
            "UserId" text NOT NULL REFERENCES "DemoUsers"("Id") ON DELETE CASCADE,
            "CenterId" text NOT NULL,
            PRIMARY KEY ("UserId","CenterId")
        );
        """);

    // Grants survive resets of the operational catalog, just like DemoUsers.
    protected override void Down(MigrationBuilder m)=>throw new NotSupportedException("Preserve center authorizations; use a forward migration.");
}
