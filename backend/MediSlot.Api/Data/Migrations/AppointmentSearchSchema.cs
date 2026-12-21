using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace MediSlot.Api.Data.Migrations;

[DbContext(typeof(MediSlotDbContext))]
[Migration("202612210001_AppointmentSearchSchema")]
public sealed class AppointmentSearchSchema:Migration
{
    protected override void Up(MigrationBuilder m)=>m.Sql("""
        CREATE FUNCTION medislot_fold(text) RETURNS text
        LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
            SELECT lower(regexp_replace(normalize($1, NFD), U&'[\0300-\036f]', '', 'g'))
        $$;
        """);

    protected override void Down(MigrationBuilder m)=>m.Sql("DROP FUNCTION medislot_fold(text);");
}
