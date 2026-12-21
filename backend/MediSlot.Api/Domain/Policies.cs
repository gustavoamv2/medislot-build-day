namespace MediSlot.Api.Domain;

public static class Policies
{
    public static string[] States => ["agendada","confirmada","llego","atendida","cancelada","no_asistio"];
    public static bool IsKnownState(string? state)=>state is not null&&States.Contains(state,StringComparer.Ordinal);
    public static string[] Actions(string state) => state switch
    {
        "agendada" => ["confirmada", "cancelada", "no_asistio"],
        "confirmada" => ["llego", "cancelada", "no_asistio"],
        "llego" => ["atendida"],
        _ => []
    };
    public static bool CanTransition(string from, string to) => Actions(from).Contains(to, StringComparer.Ordinal);
    // Admission/outcome states cannot be recorded for a future local calendar day.
    // Confirmation and cancellation remain valid before the appointment date.
    public static bool CanRecordStateOnDate(string state,DateTime startUtc,DateTime nowUtc) =>
        state is not ("llego" or "atendida" or "no_asistio") || DemoClock.LocalDate(startUtc)<=DemoClock.LocalDate(nowUtc);
    public static bool ReleasesSlot(string state, DateTime startUtc, DateTime nowUtc)
        => state == "cancelada" && startUtc - nowUtc >= TimeSpan.FromMinutes(60);
    public static int PriorityRank(string priority) => priority switch
    { "Alta" => 0, "Media" => 1, "Baja" => 2, _ => throw new ArgumentOutOfRangeException(nameof(priority)) };
    public static bool Overlaps(DateTime aStart, DateTime aEnd, DateTime bStart, DateTime bEnd)
        => aStart < bEnd && bStart < aEnd;
    public static bool InRiskWindow(DateOnly day, DateOnly reference) => day >= reference.AddDays(-90) && day <= reference;
}

public sealed class DemoClock(IConfiguration config)
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("America/Santiago");
    private readonly object gate = new();
    private DateTime nowUtc = TimeZoneInfo.ConvertTimeToUtc(new DateTime(2026,12,16,12,0,0),Zone);
    public bool Enabled => config.GetValue<bool>("DemoMode");
    public DateTime UtcNow { get { lock(gate) return Enabled ? nowUtc : DateTime.UtcNow; } }
    public static DateTimeOffset Local(DateTime utc) => TimeZoneInfo.ConvertTime(new DateTimeOffset(utc,TimeSpan.Zero),Zone);
    public static DateTime StartOfDayUtc(DateOnly day)
    {
        var start=day.ToDateTime(TimeOnly.MinValue);
        // Santiago can skip midnight at the start of daylight saving time.
        while(Zone.IsInvalidTime(start)) start=start.AddMinutes(1);
        return TimeZoneInfo.ConvertTimeToUtc(start,Zone);
    }
    public static DateOnly LocalDate(DateTime utc) => DateOnly.FromDateTime(Local(utc).DateTime);
    public bool Advance(DateTime utc)
    {
        lock(gate) { if (!Enabled || utc < nowUtc) return false; nowUtc=utc; return true; }
    }
    public object Status() => new { ahora=Local(UtcNow), zona="America/Santiago", modoDemo=Enabled };
    public void Reset(DateTime utc)
    {
        lock(gate) { if (!Enabled) throw new InvalidOperationException("Reloj demo deshabilitado."); nowUtc=utc; }
    }
}
