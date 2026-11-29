/* Stadtbaumeister – Autos, Menschen, Züge, U-Bahnen, Schiffe und Flugzeuge (nur Optik, ändert nichts am Spiel) */
(function (root) {
  'use strict';
  const { T } = root.Sim;

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const CAR_COLORS = ['#e8483b', '#f4f4f2', '#2f6fd6', '#f2c318', '#33363d', '#3fae6a'];
  // Mit E-Mobilität fahren helle Elektroautos
  const EV_COLORS = ['#f4f7f8', '#2fbcae', '#f4f7f8', '#3c8fe0', '#d7dde2', '#7ccf68'];
  const CLOTHES = ['#c4443a', '#2f5f9e', '#e0b23c', '#4a4452', '#e8e4da', '#4f8a54', '#d9728f'];
  const WAGONS = 4;
  const WAGON_GAP = 0.44;

  const inMap = (s, x, y) => x >= 0 && y >= 0 && x < s.size && y < s.size;
  const any = (list) => list[Math.floor(Math.random() * list.length)];

  function create() {
    const cars = [];
    const walkers = [];
    const metros = [];
    const trains = [];
    const boats = [];
    const flights = new Map(); // Flughafeneinheit -> { plane, next }
    const frame = { cars: new Map(), walkers: new Map(), trains: new Map(), metro: [], boats: new Map(), planes: [] };

    function reset() {
      cars.length = walkers.length = metros.length = trains.length = boats.length = 0;
      flights.clear();
    }

    const put = (map, key, item) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    };

    /* ---------- Autos ---------- */
    function updateCars(s, dt, moving, roads) {
      const n = s.size;
      const isRoad = (x, y) => inMap(s, x, y) && root.Sim.isRoad(s.type[y * n + x]);
      const turn = (car) => {
        const options = DIRS.filter(([dx, dy]) => isRoad(car.x + dx, car.y + dy));
        const forward = options.filter(([dx, dy]) => !(dx === -car.dx && dy === -car.dy));
        return any(forward.length ? forward : options);
      };
      // Wer Bus, Rad oder Bahn nimmt, steht nicht auf der Straße
      const wanted = Math.min(160, Math.floor((s.stats.pop / 22) * (1 - (s.stats.avgTransit || 0))), roads.length);
      const electric = root.Sim.hasPolicy(s, 'emobil');
      let tries = 0;
      while (cars.length < wanted && tries++ < 200) {
        const i = any(roads);
        // Auf vollen Straßen sind mehr Autos unterwegs
        if (Math.random() > 0.3 + s.traffic[i] * 0.7) continue;
        cars.push({
          x: i % n, y: (i / n) | 0, dx: 0, dy: 0, t: 1, lane: Math.random(),
          paint: Math.floor(Math.random() * CAR_COLORS.length)
        });
      }
      cars.length = Math.min(cars.length, wanted);

      for (let k = cars.length - 1; k >= 0; k--) {
        const car = cars[k];
        if (moving) {
          const here = isRoad(car.x, car.y) ? s.traffic[car.y * n + car.x] : 0;
          car.t += (dt * 0.0016) / (1 + Math.max(0, here - 0.8) * 2.5);
        }
        if (car.t >= 1) {
          car.x += car.dx;
          car.y += car.dy;
          car.t = 0;
          const dir = isRoad(car.x, car.y) ? turn(car) : null;
          if (!dir) { cars.splice(k, 1); continue; }
          [car.dx, car.dy] = dir;
        }
        // Gezeichnet wird auf der Kachel, auf der sich das Auto gerade befindet; Rechtsverkehr
        const second = car.t >= 0.5;
        const tx = car.x + (second ? car.dx : 0), ty = car.y + (second ? car.dy : 0);
        if (!isRoad(tx, ty)) continue;
        const along = second ? car.t - 1 : car.t;
        const i = ty * n + tx;
        const side = s.type[i] === T.AVENUE ? (car.lane < 0.5 ? 0.15 : 0.31) : 0.17;
        put(frame.cars, i, {
          u: car.dx * along - car.dy * side,
          v: car.dy * along + car.dx * side,
          alongU: car.dx !== 0,
          forward: car.dx || car.dy,
          color: (electric ? EV_COLORS : CAR_COLORS)[car.paint]
        });
      }
    }

    /* ---------- Fußgänger und Radfahrer ---------- */
    function updateWalkers(s, dt, moving, roads) {
      const n = s.size;
      const isRoad = (x, y) => inMap(s, x, y) && root.Sim.isRoad(s.type[y * n + x]);
      const wanted = Math.min(150, Math.floor(s.stats.pop / 28), roads.length * 2);
      const cycling = 0.15 + (s.stats.avgTransit || 0) * 0.7;
      let tries = 0;
      while (walkers.length < wanted && tries++ < 120) {
        const i = any(roads);
        walkers.push({
          x: i % n, y: (i / n) | 0, dx: 0, dy: 0, t: 1, side: Math.random() < 0.65 ? 1 : -1,
          bike: Math.random() < cycling, color: any(CLOTHES), phase: Math.random() * 10
        });
      }
      walkers.length = Math.min(walkers.length, wanted);

      for (let k = walkers.length - 1; k >= 0; k--) {
        const walker = walkers[k];
        if (moving) {
          walker.t += dt * (walker.bike ? 0.00075 : 0.00028);
          walker.phase += dt * 0.012;
        }
        if (walker.t >= 1) {
          walker.x += walker.dx;
          walker.y += walker.dy;
          walker.t = 0;
          const options = isRoad(walker.x, walker.y)
            ? DIRS.filter(([dx, dy]) => isRoad(walker.x + dx, walker.y + dy)) : [];
          const onwards = options.filter(([dx, dy]) => !(dx === -walker.dx && dy === -walker.dy));
          if (!options.length) { walkers.splice(k, 1); continue; }
          [walker.dx, walker.dy] = any(onwards.length ? onwards : options);
        }
        const second = walker.t >= 0.5;
        const tx = walker.x + (second ? walker.dx : 0), ty = walker.y + (second ? walker.dy : 0);
        if (!isRoad(tx, ty)) continue;
        const along = second ? walker.t - 1 : walker.t;
        const i = ty * n + tx;
        // Auf dem Gehweg, Radfahrer etwas näher an der Fahrbahn
        const side = (s.type[i] === T.AVENUE ? 0.45 : walker.bike ? 0.28 : 0.355) * walker.side;
        put(frame.walkers, i, {
          u: walker.dx ? walker.dx * along : side,
          v: walker.dx ? side : walker.dy * along,
          bike: walker.bike, color: walker.color,
          step: walker.bike ? 0 : Math.abs(Math.sin(walker.phase)) * 0.9
        });
      }
    }

    /* ---------- U-Bahnen ---------- */
    function updateMetros(s, dt, moving) {
      const n = s.size;
      const inTube = (x, y) => inMap(s, x, y) && s.tube[y * n + x] === 1;
      // Je Linie mit fahrenden Stationen ein Zug
      const homes = new Map();
      for (let i = 0; i < s.type.length; i++) {
        if (s.type[i] === T.SUBSTATION && s.active[i] && !homes.has(s.line[i])) homes.set(s.line[i], i);
      }
      for (let k = metros.length - 1; k >= 0; k--) {
        const metro = metros[k];
        const [x, y] = metro.route[0];
        const fine = homes.has(metro.line) && metro.route.every(([a, b]) => inTube(a, b)) && s.line[y * n + x] === metro.line;
        if (!fine) metros.splice(k, 1);
      }
      for (const [line, i] of homes) {
        if (metros.length >= 8 || metros.some((m) => m.line === line)) continue;
        const start = [i % n, (i / n) | 0];
        metros.push({ line, route: [start, start], t: 1 });
      }

      for (const metro of metros) {
        if (moving) metro.t += dt * 0.0034;
        while (metro.t >= 1) {
          const [x, y] = metro.route[0], [px, py] = metro.route[1];
          const dx = x - px, dy = y - py;
          const options = DIRS.filter(([ax, ay]) => inTube(x + ax, y + ay));
          if (!options.length) { metro.t = 0; break; }
          const straight = options.find(([ax, ay]) => ax === dx && ay === dy);
          const onwards = options.filter(([ax, ay]) => !(ax === -dx && ay === -dy));
          const [ax, ay] = straight && Math.random() < 0.8 ? straight : any(onwards.length ? onwards : options);
          metro.route.unshift([x + ax, y + ay]);
          metro.route.length = Math.min(metro.route.length, 5);
          metro.t -= 1;
        }
        // Punkt `back` Felder hinter der Zugspitze
        const at = (back) => {
          let behind = metro.t - back, segment = 1;
          while (behind < 0 && segment < metro.route.length - 1) { behind += 1; segment++; }
          behind = Math.max(0, behind);
          const [ax, ay] = metro.route[segment], [bx, by] = metro.route[segment - 1];
          return [ax + (bx - ax) * behind, ay + (by - ay) * behind];
        };
        frame.metro.push({ line: metro.line, cars: [0, 0.7, 1.4].map((back) => [at(back), at(back + 0.4)]) });
      }
    }

    /* ---------- Züge ---------- */
    function updateTrains(s, dt, moving) {
      const n = s.size;
      const isRail = (x, y) => inMap(s, x, y) && root.Sim.isRail(s.type[y * n + x]);
      // Startpunkte: Gleise neben arbeitenden Bahnhöfen
      const stops = [];
      let stations = 0;
      for (let i = 0; i < s.type.length; i++) {
        if (s.type[i] !== T.STATION || !s.active[i]) continue;
        if (!s.part[i]) stations++;
        for (const [dx, dy] of DIRS) if (isRail((i % n) + dx, ((i / n) | 0) + dy)) stops.push([(i % n) + dx, ((i / n) | 0) + dy]);
      }
      const wanted = stops.length ? Math.min(3, stations) : 0;
      while (trains.length < wanted) {
        const start = any(stops);
        // route[0] ist das Ziel, dahinter liegen die zuletzt befahrenen Felder
        trains.push({ route: [start, start], t: 1 });
      }
      trains.length = Math.min(trains.length, wanted);

      for (let k = trains.length - 1; k >= 0; k--) {
        const train = trains[k];
        if (train.route.some(([x, y]) => !isRail(x, y))) { trains.splice(k, 1); continue; }
        if (moving) train.t += dt * 0.0024;
        if (train.t >= 1) {
          const [x, y] = train.route[0], [px, py] = train.route[1];
          const dx = x - px, dy = y - py;
          const options = DIRS.filter(([ax, ay]) => isRail(x + ax, y + ay));
          if (!options.length) { trains.splice(k, 1); continue; }
          const straight = options.find(([ax, ay]) => ax === dx && ay === dy);
          const onwards = options.filter(([ax, ay]) => !(ax === -dx && ay === -dy));
          const [ax, ay] = straight || any(onwards.length ? onwards : options);
          train.route.unshift([x + ax, y + ay]);
          train.route.length = Math.min(train.route.length, 5);
          train.t = 0;
        }
        for (let w = 0; w < WAGONS; w++) {
          let behind = train.t - w * WAGON_GAP, segment = 1;
          while (behind < 0 && segment < train.route.length - 1) { behind += 1; segment++; }
          if (behind < 0) continue;
          const [ax, ay] = train.route[segment], [bx, by] = train.route[segment - 1];
          const x = ax + (bx - ax) * behind, y = ay + (by - ay) * behind;
          const tx = Math.round(x), ty = Math.round(y);
          if (!isRail(tx, ty)) continue;
          put(frame.trains, ty * n + tx, { u: x - tx, v: y - ty, alongU: ax !== bx, head: w === 0 });
        }
      }
      for (const list of frame.trains.values()) list.sort((a, b) => a.u + a.v - b.u - b.v);
    }

    /* ---------- Schiffe ---------- */
    function updateBoats(s, dt, moving) {
      const n = s.size;
      const open = (x, y) => {
        const tx = Math.floor(x), ty = Math.floor(y);
        return inMap(s, tx, ty) && s.terrain[ty * n + tx] === 1 && s.type[ty * n + tx] === 0;
      };
      // freies Wasser rund um Häfen und Yachthäfen
      const homes = [];
      let wanted = 0;
      for (let i = 0; i < s.type.length; i++) {
        const type = s.type[i];
        if ((type !== T.MARINA && type !== T.HARBOR) || s.part[i] || !s.active[i]) continue;
        wanted += type === T.MARINA ? 3 : 2;
        const x = i % n, y = (i / n) | 0;
        for (let dy = -3; dy <= 4; dy++) {
          for (let dx = -3; dx <= 4; dx++) {
            if (open(x + dx + 0.5, y + dy + 0.5)) homes.push({ x: x + dx + 0.5, y: y + dy + 0.5, sail: type === T.MARINA });
          }
        }
      }
      wanted = homes.length ? Math.min(8, wanted) : 0;
      while (boats.length < wanted) {
        const home = any(homes);
        boats.push({
          x: home.x, y: home.y, heading: Math.random() * Math.PI * 2, sail: home.sail,
          hull: home.sail ? '#f2f1ea' : any(['#8d3b32', '#2f4a68', '#3d4a52'])
        });
      }
      boats.length = Math.min(boats.length, wanted);

      for (let k = boats.length - 1; k >= 0; k--) {
        const boat = boats[k];
        if (!open(boat.x, boat.y)) { boats.splice(k, 1); continue; }
        if (moving) {
          const speed = dt * (boat.sail ? 0.00045 : 0.0006);
          const nx = boat.x + Math.cos(boat.heading) * speed, ny = boat.y + Math.sin(boat.heading) * speed;
          // Vor dem Ufer abdrehen
          if (open(boat.x + Math.cos(boat.heading) * 0.8, boat.y + Math.sin(boat.heading) * 0.8) && open(nx, ny)) {
            boat.x = nx;
            boat.y = ny;
            boat.heading += (Math.random() - 0.5) * 0.02;
          } else boat.heading += dt * 0.003;
        }
        const tx = Math.floor(boat.x), ty = Math.floor(boat.y);
        const u = boat.x - tx - 0.5, v = boat.y - ty - 0.5;
        // Richtung vom Karten- ins Bildschirmmaß umrechnen
        const sx = Math.cos(boat.heading) - Math.sin(boat.heading);
        const sy = (Math.cos(boat.heading) + Math.sin(boat.heading)) * 0.5;
        put(frame.boats, ty * n + tx, {
          dx: (u - v) * 32, dy: (u + v) * 16, heading: Math.atan2(sy * 2, sx), sail: boat.sail, hull: boat.hull
        });
      }
    }

    /* ---------- Flugzeuge ---------- */
    // Je Flughafeneinheit startet und landet ein Flugzeug; von großen Anlagen deutlich öfter
    function updatePlanes(s, dt, moving) {
      const n = s.size;
      const homes = new Map();
      for (let i = 0; i < s.type.length; i++) {
        if (s.type[i] === T.AIRPORT && !s.part[i] && s.active[i] && !homes.has(s.unit[i])) homes.set(s.unit[i], i);
      }
      for (const unit of flights.keys()) if (!homes.has(unit)) flights.delete(unit);
      for (const [unit, airport] of homes) {
        if (!flights.has(unit)) flights.set(unit, { plane: null, next: 4000 });
        const flight = flights.get(unit);
        const pause = [1, 0.45, 0.25][s.tier[airport]];
        if (!flight.plane) {
          if (!moving) continue;
          flight.next -= dt;
          if (flight.next <= 0) {
            flight.plane = { age: 0, landing: Math.random() < 0.4 };
            flight.next = (9000 + Math.random() * 9000) * pause;
          }
          continue;
        }
        const plane = flight.plane;
        if (moving) plane.age += dt;
        const progress = plane.age / 11000;
        if (progress >= 1) { flight.plane = null; continue; }
        // Die Startbahn verläuft entlang der u-Achse
        const flown = (plane.landing ? progress - 1 : progress) * 46;
        const x = (airport % n) + 2 + flown + (plane.landing ? 0.8 : -0.8);
        const y = ((airport / n) | 0) + 3.2;
        const climb = Math.max(0, Math.abs(flown) - 2.5);
        frame.planes.push({ x: (x - y) * 32, y: (x + y) * 16, height: 6 + Math.min(260, climb * climb * 1.1), angle: Math.PI / 4 });
      }
    }

    // Liefert, was in diesem Bild zu sehen ist
    function update(s, dt, moving) {
      frame.cars.clear();
      frame.walkers.clear();
      frame.metro.length = 0;
      frame.trains.clear();
      frame.boats.clear();
      frame.planes.length = 0;
      const roads = [];
      for (let i = 0; i < s.type.length; i++) if (root.Sim.isRoad(s.type[i])) roads.push(i);
      updateCars(s, dt, moving, roads);
      updateWalkers(s, dt, moving, roads);
      updateMetros(s, dt, moving);
      updateTrains(s, dt, moving);
      updateBoats(s, dt, moving);
      updatePlanes(s, dt, moving);
      return frame;
    }

    return { update, reset };
  }

  root.Vehicles = { create };
})(window);
