using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612210002_DoctorIdentityConstraintSchema")]
public sealed class DoctorIdentityConstraintSchema:Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        CREATE UNIQUE INDEX ux_demo_user_professional ON "DemoUsers" ("ProfessionalId") WHERE "ProfessionalId" IS NOT NULL;
        """);

    protected override void Down(MigrationBuilder m)=>m.Sql("DROP INDEX ux_demo_user_professional;");
}