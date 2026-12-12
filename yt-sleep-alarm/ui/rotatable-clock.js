/**
 * Pure rotary math helpers for continuous mechanical clock dragging.
 */
export function applyMinuteRotation(hour, prevMinute, nextMinute) {
  let nextHour = hour;
  const delta = nextMinute - prevMinute;
  if (delta < -30) {
    nextHour = (hour + 1) % 24;
  } else if (delta > 30) {
    nextHour = (hour + 23) % 24;
  }
  return { hour: nextHour, minute: nextMinute };
}

export function applyHourRotation(prevHour, nextHour12) {
  const prevHour12 = prevHour % 12;
  let isPm = prevHour >= 12;
  const delta = nextHour12 - prevHour12;
  if (delta < -6 || delta > 6) {
    isPm = !isPm;
  }
  return (isPm ? 12 : 0) + (nextHour12 % 12);
}

export function adjustClockByMinutes(hour, minute, deltaMinutes) {
  const total = (((hour * 60 + minute + deltaMinutes) % 1440) + 1440) % 1440;
  return {
    hour: Math.floor(total / 60),
    minute: total % 60
  };
}

/**
 * Tactile dual-hand rotatable analog clock component with outer rotary bezel
 * and mouse-wheel fine-tuning.
 */
export class RotatableClock {
  constructor(svgEl, { getTime, onChange }) {
    this.svg = svgEl;
    this.getTime = getTime;
    this.onChange = onChange;
    this.dragTarget = null; // "hour" | "minute"
    this._buildDial();
    this._bindEvents();
    this.render();
  }

  _buildDial() {
    this.svg.innerHTML = `
      <defs>
        <radialGradient id="dialGrad" cx="50%" cy="40%" r="65%">
          <stop offset="0%" stop-color="#1d202b" />
          <stop offset="100%" stop-color="#11131a" />
        </radialGradient>
      </defs>
      <!-- Outer rotatable bezel ring -->
      <circle cx="110" cy="110" r="103" class="rotary-bezel-ring" />
      <circle cx="110" cy="110" r="95" class="rotary-bezel-inner" />
      <circle cx="110" cy="110" r="89" fill="url(#dialGrad)" class="clock-face" />
      <g class="clock-ticks"></g>
      <g class="clock-numerals"></g>
      <!-- Bezel grip marker (rotates with minute) -->
      <circle class="bezel-marker" cx="110" cy="11" r="4" />
      <!-- Hour hand -->
      <line class="hand-hour" x1="110" y1="110" x2="110" y2="62" />
      <circle class="hand-hour-grip" cx="110" cy="62" r="9" />
      <!-- Minute hand -->
      <line class="hand-minute" x1="110" y1="110" x2="110" y2="30" />
      <circle class="hand-minute-grip" cx="110" cy="30" r="10" />
      <!-- Center pinion -->
      <circle cx="110" cy="110" r="5" class="clock-pinion" />
      <circle cx="110" cy="110" r="2" class="clock-pinion-core" />
    `;

    this.ticksGroup = this.svg.querySelector(".clock-ticks");
    this.numeralsGroup = this.svg.querySelector(".clock-numerals");
    this.bezelMarker = this.svg.querySelector(".bezel-marker");
    this.hourHand = this.svg.querySelector(".hand-hour");
    this.hourGrip = this.svg.querySelector(".hand-hour-grip");
    this.minuteHand = this.svg.querySelector(".hand-minute");
    this.minuteGrip = this.svg.querySelector(".hand-minute-grip");

    const ticks = [];
    for (let i = 0; i < 60; i += 1) {
      const a = (i * 6 - 90) * (Math.PI / 180);
      const isMajor = i % 5 === 0;
      const r1 = isMajor ? 81 : 84;
      const r2 = 88;
      ticks.push(
        `<line x1="${(110 + r1 * Math.cos(a)).toFixed(1)}" y1="${(110 + r1 * Math.sin(a)).toFixed(1)}" x2="${(
          110 +
          r2 * Math.cos(a)
        ).toFixed(1)}" y2="${(110 + r2 * Math.sin(a)).toFixed(1)}" class="${
          isMajor ? "clock-tick-major" : "clock-tick"
        }" />`
      );
    }
    this.ticksGroup.innerHTML = ticks.join("");

    const nums = [];
    for (let i = 1; i <= 12; i += 1) {
      const a = (i * 30 - 90) * (Math.PI / 180);
      const x = 110 + 68 * Math.cos(a);
      const y = 110 + 68 * Math.sin(a);
      const isCardinal = i % 3 === 0;
      nums.push(
        `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="clock-num ${
          isCardinal ? "cardinal" : ""
        }" data-hour-num="${i}">${i}</text>`
      );
    }
    this.numeralsGroup.innerHTML = nums.join("");
  }

  _pointerToPolar(clientX, clientY) {
    const rect = this.svg.getBoundingClientRect();
    const scaleX = 220 / rect.width;
    const scaleY = 220 / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const dx = x - 110;
    const dy = y - 110;
    const dist = Math.hypot(dx, dy);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    return { x, y, dist, deg };
  }

  _pickDragTarget(polar) {
    const { hour, minute } = this.getTime();
    const hourDeg = (((hour % 12) + minute / 60) * 30) % 360;
    const hourTipDist = Math.hypot(
      polar.x - (110 + 48 * Math.cos((hourDeg - 90) * (Math.PI / 180))),
      polar.y - (110 + 48 * Math.sin((hourDeg - 90) * (Math.PI / 180)))
    );

    const minDeg = minute * 6;
    const minTipDist = Math.hypot(
      polar.x - (110 + 78 * Math.cos((minDeg - 90) * (Math.PI / 180))),
      polar.y - (110 + 78 * Math.sin((minDeg - 90) * (Math.PI / 180)))
    );

    // Outer bezel always rotates smoothly via minutes; grabbing near hour tip rotates hour hand
    if (polar.dist < 60 && hourTipDist < minTipDist + 10) {
      return "hour";
    }
    return "minute";
  }

  _applyPointer(clientX, clientY) {
    const polar = this._pointerToPolar(clientX, clientY);
    const current = this.getTime();

    if (this.dragTarget === "hour") {
      const sector = Math.round(polar.deg / 30) % 12;
      const nextHour = applyHourRotation(current.hour, sector);
      if (nextHour !== current.hour) {
        this.onChange({ hour: nextHour, minute: current.minute });
      }
      return;
    }

    const nextMinute = Math.round(polar.deg / 6) % 60;
    if (nextMinute !== current.minute) {
      const updated = applyMinuteRotation(current.hour, current.minute, nextMinute);
      this.onChange(updated);
    }
  }

  _bindEvents() {
    this.svg.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const polar = this._pointerToPolar(e.clientX, e.clientY);
      this.dragTarget = this._pickDragTarget(polar);
      this.svg.classList.add("is-dragging");
      this.svg.setPointerCapture(e.pointerId);
      this._applyPointer(e.clientX, e.clientY);
    });

    this.svg.addEventListener("pointermove", (e) => {
      if (!this.dragTarget) return;
      this._applyPointer(e.clientX, e.clientY);
    });

    const endDrag = () => {
      if (!this.dragTarget) return;
      this.dragTarget = null;
      this.svg.classList.remove("is-dragging");
    };
    this.svg.addEventListener("pointerup", endDrag);
    this.svg.addEventListener("pointercancel", endDrag);

    this.svg.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const step = e.shiftKey ? 15 : e.altKey ? 60 : 1;
        const dir = e.deltaY < 0 ? 1 : -1;
        const current = this.getTime();
        this.onChange(adjustClockByMinutes(current.hour, current.minute, dir * step));
      },
      { passive: false }
    );
  }

  render() {
    const { hour, minute } = this.getTime();
    const minDeg = minute * 6;
    const minRad = (minDeg - 90) * (Math.PI / 180);
    const mx = 110 + 78 * Math.cos(minRad);
    const my = 110 + 78 * Math.sin(minRad);

    const bx = 110 + 99 * Math.cos(minRad);
    const by = 110 + 99 * Math.sin(minRad);

    const hourDeg = ((hour % 12) + minute / 60) * 30;
    const hourRad = (hourDeg - 90) * (Math.PI / 180);
    const hx = 110 + 48 * Math.cos(hourRad);
    const hy = 110 + 48 * Math.sin(hourRad);

    this.minuteHand.setAttribute("x2", mx.toFixed(1));
    this.minuteHand.setAttribute("y2", my.toFixed(1));
    this.minuteGrip.setAttribute("cx", mx.toFixed(1));
    this.minuteGrip.setAttribute("cy", my.toFixed(1));
    this.bezelMarker.setAttribute("cx", bx.toFixed(1));
    this.bezelMarker.setAttribute("cy", by.toFixed(1));

    this.hourHand.setAttribute("x2", hx.toFixed(1));
    this.hourHand.setAttribute("y2", hy.toFixed(1));
    this.hourGrip.setAttribute("cx", hx.toFixed(1));
    this.hourGrip.setAttribute("cy", hy.toFixed(1));

    const activeNum = hour % 12 === 0 ? 12 : hour % 12;
    this.numeralsGroup.querySelectorAll("[data-hour-num]").forEach((node) => {
      node.classList.toggle("active", Number(node.dataset.hourNum) === activeNum);
    });
  }
}
