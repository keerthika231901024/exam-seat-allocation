import { colorFor, groupLabel, seatLabel, studentGroupKey } from '../utils/helpers.js';

/**
 * Visual classroom layout.
 *  privateMode: hide all names/register numbers (student portal) and highlight one seat.
 */
export default function SeatingGrid({ room, studentsById, groups = [], onSeatClick, selectedSeatNo, highlightSeatNo, privateMode, mode }) {
  const byPos = new Map(room.seats.map((s) => [`${s.row}:${s.col}`, s]));
  const rows = Array.from({ length: room.rows }, (_, i) => i + 1);
  const benches = Array.from({ length: room.cols }, (_, i) => i + 1);

  return (
    <div className={`seating ${privateMode ? 'seating-private' : ''} ${mode ? `mode-${mode}` : ''}`}>
      <div className="blackboard">
        <span>BLACKBOARD</span>
        <small>Front of the examination hall</small>
      </div>
      <div className="seating-scroll">
        <div className="seating-rows">
          {rows.map((r) => (
            <div className="seat-row" key={r}>
              <span className="row-label">R{r}</span>
              {benches.map((b) => {
                const cells = Array.from({ length: room.perBench }, (_, p) => byPos.get(`${r}:${(b - 1) * room.perBench + p + 1}`));
                if (cells.every((c) => !c)) return <div key={b} className="bench bench-missing" style={{ '--per': room.perBench }} />;
                return (
                  <div key={b} className="bench" style={{ '--per': room.perBench }}>
                    {cells.map((seat, p) => {
                      if (!seat) return <div key={p} className="seat seat-none" />;
                      const st = seat.studentId ? studentsById[seat.studentId] : null;
                      const label = seatLabel(room.roomNo, seat.seatNo);
                      const isMine = highlightSeatNo === seat.seatNo;
                      if (privateMode) {
                        return (
                          <div key={p} className={`seat ${isMine ? 'seat-mine' : seat.studentId ? 'seat-taken' : 'seat-empty'}`} title={isMine ? 'Your seat' : undefined}>
                            <span className="seat-no">{seat.seatNo}</span>
                            {isMine && <span className="seat-you">YOU</span>}
                          </div>
                        );
                      }
                      const color = st ? colorFor(groups, studentGroupKey(st)) : null;
                      const Tag = onSeatClick ? 'button' : 'div';
                      return (
                        <Tag
                          key={p}
                          type={onSeatClick ? 'button' : undefined}
                          className={`seat ${st ? 'seat-filled' : 'seat-empty'} ${selectedSeatNo === seat.seatNo ? 'seat-selected' : ''} ${isMine ? 'seat-mine' : ''}`}
                          style={color ? { background: color.bg, borderColor: color.border, color: color.text } : undefined}
                          onClick={onSeatClick ? () => onSeatClick(seat) : undefined}
                          title={st ? `${label} · ${st.name} · ${st.regNo} · ${st.className} ${st.section}` : `${label} · Empty`}
                        >
                          <span className="seat-no">{label}</span>
                          {st ? (
                            <>
                              <span className="seat-name">{st.name}</span>
                              <span className="seat-reg">{st.regNo}</span>
                              <span className="seat-class">
                                {st.className} · Sec {st.section}
                              </span>
                            </>
                          ) : (
                            <span className="seat-empty-text">Empty</span>
                          )}
                        </Tag>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="door-row">
        <span className="door">Entrance</span>
      </div>
    </div>
  );
}

export function ColorLegend({ groups, counts }) {
  return (
    <div className="legend">
      {groups.map((g) => {
        const c = colorFor(groups, g);
        return (
          <span key={g} className="legend-item">
            <i style={{ background: c.bg, borderColor: c.border }} />
            {groupLabel(g)}
            {counts && <b>{counts[g] || 0}</b>}
          </span>
        );
      })}
      <span className="legend-item">
        <i className="legend-empty" />
        Empty seat
      </span>
    </div>
  );
}
