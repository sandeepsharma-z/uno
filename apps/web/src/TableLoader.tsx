export function TableLoader({ label, error }: { label: string; error?: string }) {
  return <div className="table-loader" role={error ? "alert" : "status"}>
    <div className="deal-fan" aria-hidden="true"><i /><i /><i /></div>
    <div className="deal-brand">Uno <b>Bash</b></div>
    {error ? <><span>{error}</span><a href="/">Back home</a></> :
      <><span>{label}…</span><div className="deal-track" aria-hidden="true" /></>}
  </div>;
}
