using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.VisualBasic.FileIO;

namespace MediSlot.Api.Data;

public sealed class SeedImporter(MediSlotDbContext db, ILogger<SeedImporter> logger,IConfiguration config)
{
    private const string CenterId = "CEN-01"; // Explicitly given in LEEME.txt.
    private const string SeedId = "P1-initial-v1";
    private static readonly TimeZoneInfo Santiago = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");

    public async Task ImportAsync(string root, CancellationToken ct = default,bool reset=false)
    {
        var required = new[]
        {
            "agenda.csv","centros.csv","lista_espera.csv","historial_asistencia.csv","LEEME.txt","CODIGOS_N231.md","ejemplos_aceptacion.json",
            "codigos_n231/especialidad-subespecialidad_medica_v1.0.0.csv","codigos_n231/consulta_clinica_v1.0.0.csv",
            "codigos_n231/tipo_identificador_v1.0.0.csv","codigos_n231/region_v1.0.0.csv","codigos_n231/comuna_v1.0.0.csv"
        };
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var name in required.OrderBy(x => x, StringComparer.Ordinal))
        {
            var path = Path.Combine(root,name);
            if (!File.Exists(path)) throw new FileNotFoundException($"Archivo del desafío ausente: {name}",path);
            hash.AppendData(Encoding.UTF8.GetBytes(name+"\0"));
            hash.AppendData(await File.ReadAllBytesAsync(path,ct));
        }
        var digest = Convert.ToHexString(hash.GetHashAndReset());
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Serializes seed executions, not normal application operations.
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(120260216);",ct);
        var receipt = await db.SeedReceipts.FindAsync([SeedId],ct);
        if (receipt is not null)
        {
            if (receipt.Digest != digest) throw new InvalidOperationException("Los archivos de origen cambiaron. No se sobrescribirán datos existentes.");
            if(!reset)
            {
                if(config["Auth:Mode"]=="clinical") await SecondaryCenterDemo.EnsureAsync(db,ct);
                await SyntheticProfiles.EnsureAsync(db,ct);
                await SyntheticClinicalRecords.EnsureAsync(db,ct);
                await EnsureDoctorActors(ct);
                await tx.CommitAsync(ct);
                logger.LogInformation("Seed ya aplicado; sin cambios.");
                return;
            }
            // Reset is callable only from an explicitly enabled isolated demo. No CASCADE or wildcard.
            await db.Database.ExecuteSqlRawAsync("""
                TRUNCATE TABLE "DoctorNotifications", "ClinicalVisits", "ClinicalEncounters", "ClinicalObservations", "PatientProfiles", "ProfessionalProfiles", "Reminders", "OperationReceipts", "AppointmentEvents", "OfferEvents", "Offers", "Slots",
                  "SeedReceipts", "Actors", "AttendanceHistory", "WaitEntries", "Appointments", "Boxes", "Professionals",
                  "Patients", "Centers", "Communes", "Regions", "IdentifierTypes", "ConsultationTypes", "Specialties";
                """,ct);
            db.ChangeTracker.Clear();
        }
        else if(reset) throw new InvalidOperationException("No se reinicia una base sin recibo de datos ficticios verificado.");

        var agenda = Read(root,"agenda.csv",",","cita_id","fecha_hora","duracion_min","profesional_id","box","especialidad","especialidad_codigo","tipo_consulta_codigo","paciente_id","tipo_identificador","estado");
        var waiting = Read(root,"lista_espera.csv",",","paciente_id","tipo_identificador","especialidad","especialidad_codigo","prioridad","fecha_ingreso","centro_id");
        var history = Read(root,"historial_asistencia.csv",",","paciente_id","fecha","estado_final");
        var centers = Read(root,"centros.csv",",","centro_id","nombre","codigo_deis","region_codigo","comuna_codigo");
        List<Dictionary<string,string>> Cat(string name) => Read(root,"codigos_n231/"+name,";","Código","Valor");
        var sourceLabels = agenda.Concat(waiting).GroupBy(r => r["especialidad_codigo"])
            .ToDictionary(g=>g.Key,g=>g.Select(r=>r["especialidad"]).Distinct().Single());
        var spec = Cat("especialidad-subespecialidad_medica_v1.0.0.csv")
            .Select(r=>new Specialty { Code=r["Código"], Value=r["Valor"], Alias=sourceLabels.GetValueOrDefault(r["Código"],r["Valor"]) }).ToList();
        db.Specialties.AddRange(spec);
        db.ConsultationTypes.AddRange(Cat("consulta_clinica_v1.0.0.csv").Select(r=>new ConsultationType{Code=r["Código"],Value=r["Valor"]}));
        db.IdentifierTypes.AddRange(Cat("tipo_identificador_v1.0.0.csv").Select(r=>new IdentifierType{Code=r["Código"],Value=r["Valor"]}));
        db.Regions.AddRange(Cat("region_v1.0.0.csv").Select(r=>new Region{Code=r["Código"],Value=r["Valor"]}));
        db.Communes.AddRange(Cat("comuna_v1.0.0.csv").Select(r=>new Commune{Code=r["Código"],Value=r["Valor"]}));
        db.Centers.AddRange(centers.Select(r=>new Center{Id=r["centro_id"],Name=r["nombre"],DeisCode=r["codigo_deis"],RegionCode=r["region_codigo"],CommuneCode=r["comuna_codigo"]}));
        var knownTypes = agenda.Concat(waiting).GroupBy(r=>r["paciente_id"]).ToDictionary(g=>g.Key,g=>g.Select(r=>r["tipo_identificador"]).Distinct().Single());
        var patientIds = agenda.Concat(waiting).Concat(history).Select(r=>r["paciente_id"]).Distinct().ToList();
        db.Patients.AddRange(patientIds.Select(id=>new Patient{Id=id,IdentifierTypeCode=knownTypes.GetValueOrDefault(id)}));
        db.Professionals.AddRange(agenda.GroupBy(r=>r["profesional_id"]).Select(g=>new Professional
        {Id=g.Key,CenterId=CenterId,SpecialtyCode=g.Select(r=>r["especialidad_codigo"]).Distinct().Single()}));
        db.Boxes.AddRange(agenda.Select(r=>r["box"]).Distinct().Select(id=>new Box{Id=id,CenterId=CenterId}));
        db.Appointments.AddRange(agenda.Select(r =>
        {
            var start = ParseLocal(r["fecha_hora"]);
            var duration = int.Parse(r["duracion_min"],CultureInfo.InvariantCulture);
            if (duration <= 0) throw new FormatException($"Duración inválida de {r["cita_id"]}");
            return new Appointment { Id=r["cita_id"], PatientId=r["paciente_id"], CenterId=CenterId,
                ProfessionalId=r["profesional_id"], BoxId=r["box"], SpecialtyCode=r["especialidad_codigo"], SpecialtySourceLabel=r["especialidad"],
                ConsultationTypeCode=r["tipo_consulta_codigo"], IdentifierTypeCode=r["tipo_identificador"],
                StartUtc=start, EndUtc=start.AddMinutes(duration), State=r["estado"], Version=1 };
        }));
        db.WaitEntries.AddRange(waiting.Select(r=>new WaitEntry { PatientId=r["paciente_id"], CenterId=r["centro_id"],
            SpecialtyCode=r["especialidad_codigo"], SpecialtySourceLabel=r["especialidad"], IdentifierTypeCode=r["tipo_identificador"],
            Priority=r["prioridad"], EntryDate=ParseDate(r["fecha_ingreso"]), Active=true }));
        db.AttendanceHistory.AddRange(history.Select((r,i)=>new Attendance{SourceRow=i+2,PatientId=r["paciente_id"],Date=ParseDate(r["fecha"]),FinalState=r["estado_final"]}));
        // Actors are clearly marked as synthetic. Source clinical entities are not fabricated.
        db.Actors.AddRange(new DemoActor{Id="SEC-DEMO-01",Name="Secretaria demo 1",Role="secretaria",CenterId=CenterId},
            new DemoActor{Id="SEC-DEMO-02",Name="Secretaria demo 2",Role="secretaria",CenterId=CenterId},
            new DemoActor{Id="JEF-DEMO-01",Name="Jefatura demo",Role="jefa",CenterId=CenterId});
        db.SeedReceipts.Add(new SeedReceipt{Id=SeedId,Digest=digest,ImportedAtUtc=DateTime.UtcNow});
        // Database foreign keys and exclusions validate imported rows; no slot is fabricated for imported cancellations.
        await db.SaveChangesAsync(ct);
        if(config["Auth:Mode"]=="clinical") await SecondaryCenterDemo.EnsureAsync(db,ct);
        await SyntheticProfiles.EnsureAsync(db,ct);
        await SyntheticClinicalRecords.EnsureAsync(db,ct);
        await EnsureDoctorActors(ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Seed aplicado. Agenda={Agenda}, Espera={Espera}, Historial={Historial}, Pacientes={Pacientes}.",agenda.Count,waiting.Count,history.Count,patientIds.Count);
    }

    private async Task EnsureDoctorActors(CancellationToken ct)
    {
        if(config["Auth:Mode"]!="clinical") return;
        var doctors=await db.Professionals.AsNoTracking().ToListAsync(ct);
        var profiles=await db.ProfessionalProfiles.AsNoTracking().ToDictionaryAsync(p=>p.ProfessionalId,ct);
        var actorIds=(await db.Actors.AsNoTracking().Select(a=>a.Id).ToListAsync(ct)).ToHashSet();
        foreach(var p in doctors)
        {
            var id="MED-"+p.Id;
            if(actorIds.Contains(id)) continue;
            var profile=profiles[p.Id];
            db.Actors.Add(new DemoActor{Id=id,Name=$"{profile.GivenNames} {profile.FamilyName} {profile.SecondFamilyName}",Role="medico",CenterId=p.CenterId});
        }
        await db.SaveChangesAsync(ct);
    }

    private static DateOnly ParseDate(string s) => DateOnly.ParseExact(s,"yyyy-MM-dd",CultureInfo.InvariantCulture);
    private static DateTime ParseLocal(string s)
    {
        var local = DateTime.ParseExact(s,"yyyy-MM-dd HH:mm",CultureInfo.InvariantCulture,DateTimeStyles.None);
        return TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(local,DateTimeKind.Unspecified),Santiago);
    }
    private static List<Dictionary<string,string>> Read(string root,string name,string delimiter,params string[] expected)
    {
        using var reader = new StreamReader(Path.Combine(root,name),new UTF8Encoding(false,true),true);
        using var parser = new TextFieldParser(reader) { TextFieldType=FieldType.Delimited, HasFieldsEnclosedInQuotes=true, TrimWhiteSpace=false };
        parser.SetDelimiters(delimiter);
        var headers = parser.ReadFields() ?? throw new FormatException($"{name}: falta encabezado");
        if (!headers.SequenceEqual(expected)) throw new FormatException($"{name}: encabezado inválido: {string.Join(",",headers)}");
        var rows = new List<Dictionary<string,string>>();
        while (!parser.EndOfData)
        {
            var line=parser.LineNumber;
            var fields=parser.ReadFields();
            if (fields is null || fields.Length!=headers.Length || fields.Any(string.IsNullOrWhiteSpace))
                throw new FormatException($"{name}, línea {line}: fila incompleta");
            rows.Add(headers.Zip(fields).ToDictionary(x=>x.First,x=>x.Second,StringComparer.Ordinal));
        }
        return rows;
    }
}
