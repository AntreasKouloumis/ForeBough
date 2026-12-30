(() => {
  const STORE = "forebough_state_v2";
  const OLD_STORE = "lineage_state_v2";
  const GEN_LABELS = ["Parents", "Grandparents", "Great-grandparents", "Great-great-grandparents", "3x great-grandparents", "4x great-grandparents", "5x great-grandparents"];
  const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

  const $ = (id) => document.getElementById(id);
  let state = null;
  let history = [];
  let pickedGens = 2;

  // ---------- data ----------

  function fresh(gens, lateral, order) {
    return { gens, lateral, order, people: {}, couples: {}, queue: [], next: 1, root: null, asked: 0, done: false };
  }

  function addPerson(props) {
    const id = "p" + state.next++;
    state.people[id] = { id, first: "", last: "", nick: "", born: null, died: null, sex: null, unknown: false, kind: "line", gen: 0, path: "", parents: null, families: [], ...props };
    return id;
  }

  function addCouple(a, b) {
    const id = "c" + state.next++;
    state.couples[id] = { id, a, b, children: [], apart: false };
    P(a).families.push(id);
    P(b).families.push(id);
    return id;
  }

  const P = (id) => state.people[id];
  const C = (id) => state.couples[id];

  const known = (id) => !!(P(id).first || P(id).last);
  const isLine = (id) => P(id).kind === "line" || P(id).kind === "you";
  const isLineCouple = (cid) => C(cid).children.some(isLine);
  // separated, or either of them had a later partner
  const isFormer = (c) => c.apart || [c.a, c.b].some((id) => P(id).families[P(id).families.length - 1] !== c.id);
  // partners outside the direct line, latest first: the current one stands closest to the person
  const sidePartners = (id) => P(id).families.filter((cid) => !isLineCouple(cid)).reverse();

  function marriedName(id) {
    const p = P(id);
    if (p.sex !== "F") return "";
    for (const cid of [...p.families].reverse()) {
      const c = C(cid);
      if (isFormer(c)) continue;
      const husband = P(c.a === id ? c.b : c.a);
      if (husband.sex === "M" && husband.last && husband.last !== p.last) return husband.last;
      return "";
    }
    return "";
  }

  function nameOf(id) {
    const p = P(id);
    const nick = p.nick ? "\u201c" + p.nick + "\u201d" : "";
    const full = [p.first, nick, p.last, marriedName(id)].filter(Boolean).join(" ");
    if (full) return full;
    return p.unknown ? "Unknown" : "?";
  }

  function firstOf(id) {
    return P(id).first || nameOf(id);
  }

  function possessive(id) {
    const n = firstOf(id);
    return n.endsWith("s") ? n + "'" : n + "'s";
  }

  function fatherOf(cid) {
    const c = C(cid);
    return [c.a, c.b].find((id) => P(id).sex === "M") || null;
  }

  function ordinal(i) {
    return ORDINALS[i - 1] || i + "th";
  }

  function greats(n) {
    if (n <= 0) return "";
    if (n === 1) return "great-";
    if (n === 2) return "great-great-";
    return n + "x great-";
  }

  function relation(id) {
    const p = P(id);
    const pick = (m, f, either) => (p.sex === "M" ? m : p.sex === "F" ? f : either);

    if (p.kind === "you") return "You";
    if (p.kind === "line") {
      const base = p.path.endsWith("F") ? "father" : "mother";
      const g = p.path.length;
      if (g === 1) return "Your " + base;
      const side = p.path[0] === "F" ? "paternal " : "maternal ";
      return "Your " + side + greats(g - 2) + "grand" + base;
    }
    if (p.kind === "sib" || p.kind === "half") {
      const half = p.kind === "half" ? "half-" : "";
      if (p.gen === 0) return "Your " + half + pick("brother", "sister", "sibling");
      return "Your " + greats(p.gen - 1) + half + pick("uncle", "aunt", "aunt or uncle");
    }
    if (p.kind === "spouse") {
      const c = C(p.families[0]);
      const anchor = c.a;
      const word = "partner";
      if (anchor === state.root) return isFormer(c) ? "Your former " + word : "Your " + word;
      return (isFormer(c) ? "Former " + word : word[0].toUpperCase() + word.slice(1)) + " of " + firstOf(anchor);
    }
    if (p.kind === "child") {
      const down = -p.gen;
      if (down === 1) return "Your " + pick("son", "daughter", "child");
      return "Your " + greats(down - 2) + pick("grandson", "granddaughter", "grandchild");
    }
    if (p.kind === "kid") {
      const parent = C(p.parents).a;
      if (P(parent).kind === "kid" || P(parent).kind === "half") return pick("Son", "Daughter", "Child") + " of " + firstOf(parent);
      if (p.gen === -1) return "Your " + pick("nephew", "niece", "niece or nephew");
      if (p.gen === 0) return "Your cousin";
      if (p.gen === 1) return "Your parent's cousin";
      return "A cousin";
    }
    return "";
  }

  // your own children and their children are "child"; a line ancestor's other
  // children are half-siblings; everyone else's children are "kid"
  function childKind(c) {
    if (c.a === state.root || P(c.a).kind === "child") return "child";
    return isLine(c.a) ? "half" : "kid";
  }

  function shortRelation(id) {
    const r = relation(id);
    if (!r.startsWith("Your ")) return r;
    const s = r.slice(5);
    return s[0].toUpperCase() + s.slice(1);
  }

  // ---------- the interview ----------

  function start(gens, lateral, order) {
    state = fresh(gens, lateral, order);
    history = [];
    state.root = addPerson({ kind: "you" });
    state.queue = [{ t: "you", pid: state.root }];
    save();
    showAsk();
  }

  // a couple that is never drawn, so brothers and sisters of the oldest generation
  // can be laid out as siblings
  function hiddenParents(id) {
    const p = P(id);
    const f = addPerson({ kind: "hidden", sex: "M", last: p.last, gen: p.gen + 1 });
    const m = addPerson({ kind: "hidden", sex: "F", gen: p.gen + 1 });
    const c = addCouple(f, m);
    C(c).hidden = true;
    C(c).children.push(id);
    p.parents = c;
    return c;
  }

  function ascend(id) {
    const p = P(id);
    if (!known(id)) return { front: [], back: [] };
    if (p.gen >= state.gens) {
      if (!state.lateral || p.kind !== "line") return { front: [], back: [] };
      // the oldest generation: no parents asked, only their brothers and sisters
      return { front: [{ t: "any", cid: hiddenParents(id), focal: id, what: "sib" }], back: [] };
    }
    const f = addPerson({ kind: "line", sex: "M", gen: p.gen + 1, path: p.path + "F" });
    const m = addPerson({ kind: "line", sex: "F", gen: p.gen + 1, path: p.path + "M" });
    const c = addCouple(f, m);
    C(c).children.push(id);
    p.parents = c;
    const front = [
      { t: "parent", pid: f, of: id, role: "father" },
      { t: "parent", pid: m, of: id, role: "mother" },
      { t: "together", cid: c },
      { t: "any", cid: c, focal: id, what: "sib" },
      { t: "later", cid: c, who: [f, m] },
    ];
    return { front, back: [{ t: "ascend", pid: f }, { t: "ascend", pid: m }] };
  }

  // With one side first, the waiting "go up a generation" steps are reordered so the
  // chosen side is finished layer by layer before the other side starts. Other
  // questions keep their place.
  function sortSides(queue) {
    const first = state.order;
    if (first !== "F" && first !== "M") return queue;
    const slots = [];
    queue.forEach((t, i) => t.t === "ascend" && slots.push(i));
    const rank = (t) => {
      const p = P(t.pid);
      const side = p.path ? (p.path[0] === first ? 0 : 1) : -1;
      return side * 100 + p.gen;
    };
    const sorted = slots.map((i) => queue[i]).sort((a, b) => rank(a) - rank(b));
    slots.forEach((i, k) => (queue[i] = sorted[k]));
    return queue;
  }

  // tasks that are worked out without asking anything
  function settle() {
    for (;;) {
      const task = state.queue[0];
      if (!task) break;
      if (task.t === "ascend") {
        state.queue.shift();
        const r = ascend(task.pid);
        state.queue = sortSides([...r.front, ...state.queue, ...r.back]);
      } else if (task.t === "later") {
        state.queue.shift();
        // no need to ask when someone newer is already there
        const latest = (pid) => P(pid).families[P(pid).families.length - 1] === task.cid;
        const front = C(task.cid).apart ? task.who.filter((pid) => known(pid) && latest(pid)).map((pid) => ({ t: "newPartner", pid, from: task.cid })) : [];
        state.queue = [...front, ...state.queue];
      } else if (task.t === "born" && P(task.pid).born) {
        state.queue.shift();
      } else if (task.t === "together" && !(known(C(task.cid).a) && known(C(task.cid).b))) {
        state.queue.shift();
      } else break;
    }
    if (!state.queue.length && state.deferred && state.deferred.length) {
      state.queue = state.deferred.map((t) => ({ ...t, revisit: true }));
      state.deferred = [];
      return settle();
    }
    if (!state.queue.length && !state.birthsAsked) {
      state.birthsAsked = true;
      const order = (gen) => (gen < 0 ? 0.5 : gen);
      const people = Object.values(state.people)
        .filter((p) => known(p.id) && !p.born && !p.bornUnknown && p.kind !== "hidden")
        .sort((a, b) => order(a.gen) - order(b.gen) || parseInt(a.id.slice(1), 10) - parseInt(b.id.slice(1), 10));
      state.queue = people.map((p, i) => ({ t: "born", pid: p.id, i: i + 1, n: people.length }));
    }
    state.done = state.queue.length === 0;
  }

  function setName(id, value) {
    const p = P(id);
    p.first = value ? value.first : "";
    p.last = value ? value.last : "";
    p.nick = value ? value.nick : "";
    p.unknown = !value;
    if (value && value.sex) p.sex = value.sex;
  }

  // one more brother, sister or child in the list being filled in
  function addListed(task) {
    const c = C(task.cid);
    let id;
    if (task.what === "sib") {
      id = addPerson({ kind: "sib", gen: P(task.focal).gen, parents: task.cid });
    } else {
      id = addPerson({ kind: childKind(c), gen: P(c.a).gen - 1, parents: task.cid });
    }
    c.children.push(id);
    return id;
  }

  function later() {
    history.push(JSON.stringify(state));
    const task = state.queue.shift();
    state.deferred = state.deferred || [];
    state.deferred.push(task);
    state.asked++;
    settle();
    save();
    state.done ? showDone() : showAsk();
  }

  function answer(value) {
    history.push(JSON.stringify(state));
    const task = state.queue.shift();
    const front = [];

    // a direct ancestor named in the second round still gets their own parents asked
    if (task.revisit && task.t === "parent" && value) {
      const cid = P(task.of).parents;
      const c = C(cid);
      const other = c.a === task.pid ? c.b : c.a;
      if (!c.asked && known(other)) front.push({ t: "together", cid }, { t: "later", cid, who: [c.a, c.b] });
      front.push({ t: "ascend", pid: task.pid });
    }

    switch (task.t) {
      case "you":
      case "parent":
      case "kid":
        setName(task.pid, value);
        if (task.t === "you") state.queue.push({ t: "spouse", pid: task.pid }, { t: "ascend", pid: task.pid });
        break;

      case "sib":
        setName(task.pid, value);
        if (value && (task.revisit || task.n)) front.push({ t: "spouse", pid: task.pid });
        break;

      case "any":
      case "more": {
        const ids = task.ids || [];
        if (value === "yes") {
          const id = addListed(task);
          front.push(
            task.what === "sib"
              ? { t: "sib", pid: id, focal: task.focal, i: ids.length + 1 }
              : { t: "kid", pid: id, cid: task.cid, i: ids.length + 1 },
            { ...task, t: "more", ids: [...ids, id] }
          );
        } else {
          C(task.cid).listDone = true;
          // everyone off the direct line gets asked who they married and their children,
          // down to two generations below you
          for (const id of ids) if (known(id) && P(id).gen > -4) front.push({ t: "spouse", pid: id });
        }
        break;
      }

      case "together":
        C(task.cid).apart = value === "no";
        C(task.cid).asked = true;
        // a former partner added later on goes before the current one, who stays current
        for (const id of [C(task.cid).a, C(task.cid).b]) {
          const list = P(id).families;
          const n = list.length;
          if (value === "no" && n > 1 && list[n - 1] === task.cid && !C(list[n - 2]).apart) list.splice(n - 2, 0, list.pop());
        }
        break;

      case "sibs": {
        const c = C(task.cid);
        const focal = P(task.focal);
        for (let i = 1; i <= value; i++) {
          const s = addPerson({ kind: "sib", gen: focal.gen, parents: task.cid });
          c.children.push(s);
          front.push({ t: "sib", pid: s, focal: task.focal, i, n: value });
        }
        break;
      }

      case "count": {
        const c = C(task.cid);
        const focal = P(task.focal);
        const extra = Math.max(0, value - 1);
        for (let i = 1; i <= extra; i++) {
          const s = addPerson({ kind: "sib", gen: focal.gen, parents: task.cid });
          c.children.push(s);
          front.push({ t: "sib", pid: s, focal: task.focal, i, n: extra });
        }
        break;
      }

      case "spouse":
        P(task.pid).spouseAsked = true;
        if (value) {
          const s = P(task.pid);
          const sp = addPerson({ kind: "spouse", gen: s.gen, sex: value.sex || null, first: value.first, last: value.last, nick: value.nick });
          const c = addCouple(s.id, sp);
          front.push({ t: "together", cid: c }, { t: "any", cid: c, what: "kid" }, { t: "later", cid: c, who: [s.id] });
        }
        break;

      case "newPartner":
        if (value) {
          const s = P(task.pid);
          if (task.add) {
            // answered here, so the interview does not ask who they married again
            const other = (t) => !(t.t === "spouse" && t.pid === s.id);
            state.queue = state.queue.filter(other);
            state.deferred = (state.deferred || []).filter(other);
            s.spouseAsked = true;
          }
          const np = addPerson({ kind: "spouse", gen: s.gen, sex: value.sex || null, first: value.first, last: value.last, nick: value.nick });
          const c = addCouple(s.id, np);
          front.push({ t: "together", cid: c }, { t: "any", cid: c, what: "kid" }, { t: "later", cid: c, who: [s.id] });
        }
        break;

      case "born":
        P(task.pid).born = value;
        P(task.pid).bornUnknown = !value;
        break;

      case "kids": {
        const c = C(task.cid);
        const kind = childKind(c);
        const gen = P(c.a).gen - 1;
        for (let i = 1; i <= value; i++) {
          const k = addPerson({ kind, gen, parents: task.cid });
          c.children.push(k);
          front.push({ t: "kid", pid: k, cid: task.cid, i, n: value });
        }
        break;
      }
    }

    state.queue = [...front, ...state.queue];
    state.asked++;
    settle();
    save();
    state.done ? showDone() : showAsk();
  }

  // a question asked out of turn from a plus on the tree; the interview goes on after it
  function askNow(task) {
    state.queue = [task, ...state.queue];
    state.done = false;
    // whoever gets added is asked for their birthday at the end as well
    state.birthsAsked = false;
  }

  // the plus for one more brother, sister or child goes straight to the name
  function addMore(cid, what, focal) {
    const before = JSON.stringify(state);
    askNow({ t: "more", cid, what, focal: focal || undefined, ids: [] });
    answer("yes");
    history[history.length - 1] = before;
    save();
  }

  function canAddPartner(id) {
    return known(id) && P(id).kind !== "spouse" && P(id).kind !== "hidden";
  }

  function addPartner(id) {
    history.push(JSON.stringify(state));
    askNow({ t: "newPartner", pid: id, add: true });
    save();
    showAsk();
  }

  // brothers and sisters hang under the parents, so while the parents are still to be
  // asked there is nothing to hang them on yet
  function canAddSibling(id) {
    const p = P(id);
    if (!known(id) || p.kind === "spouse" || p.kind === "hidden") return false;
    if (p.parents) return true;
    const waiting = [...state.queue, ...(state.deferred || [])];
    return !waiting.some((t) => t.pid === id && (t.t === "ascend" || t.t === "parent"));
  }

  function addSibling(id) {
    const before = JSON.stringify(state);
    if (!P(id).parents) hiddenParents(id);
    const cid = P(id).parents;
    addMore(cid, isLineCouple(cid) ? "sib" : "kid", id);
    history[history.length - 1] = before;
    save();
  }

  function back() {
    if (!history.length) return;
    state = JSON.parse(history.pop());
    save();
    showAsk();
  }

  function coupleNames(cid) {
    const c = C(cid);
    const names = [c.a, c.b].filter(known).map(firstOf);
    return names.length ? names.join(" and ") : null;
  }

  // "your grandfather Andreas", "Eleni's partner Petros", "you"
  function who(id) {
    if (id === state.root) return "you";
    const p = P(id);
    const name = firstOf(id);
    if (p.kind === "spouse") {
      const c = C(p.families[0]);
      const anchor = c.a;
      const word = "partner";
      const role = isFormer(c) ? "former " + word : word;
      const owner = anchor === state.root ? "your" : possessive(anchor);
      return `${owner} ${role} ${name}`;
    }
    const rel = relation(id);
    const child = rel.match(/^(Son|Daughter|Child) of (.+)$/);
    if (child) return `${possessive(C(p.parents).a)} ${child[1].toLowerCase()} ${name}`;
    if (!rel.startsWith("Your ")) return name;
    return "your " + rel.slice(5).replace(/^(paternal|maternal) /, "") + " " + name;
  }

  function describe(task) {
    const isYou = (id) => id === state.root;
    const surnameFrom = (cid) => (fatherOf(cid) ? P(fatherOf(cid)).last : "");

    if (task.t === "you") {
      return { text: "What is your name?", hint: "You will be at the bottom of the tree.", type: "name", sex: ["Man", "Woman"] };
    }
    if (task.t === "parent") {
      const text = isYou(task.of) ? `Who is your ${task.role}?` : `Who is the ${task.role} of ${who(task.of)}?`;
      const last = task.role === "father" ? P(task.of).last : "";
      return { text, hint: relation(task.pid), type: "name", last, skip: "Nobody knows" };
    }
    if (task.t === "together") {
      const c = C(task.cid);
      return {
        text: isYou(c.a) || isYou(c.b)
          ? `Did you and ${who(isYou(c.a) ? c.b : c.a)} stay together?`
          : `Did ${who(c.a)} and ${P(c.b).kind === "spouse" ? firstOf(c.b) : who(c.b)} stay together?`,
        hint: "Pick no if either of them later had a new partner or children with someone else.",
        type: "choice",
        choices: [
          { label: "Yes", value: "yes" },
          { label: "No, they separated", value: "no" },
        ],
      };
    }
    if (task.t === "count") {
      const c = C(task.cid);
      const names = known(c.a) && known(c.b) ? `${who(c.a)} and ${who(c.b)}` : coupleNames(task.cid);
      let text;
      if (isYou(task.focal)) text = "How many children did your parents have together, including you?";
      else if (names) text = `How many children did ${names} have together, including ${who(task.focal)}?`;
      else text = `How many brothers and sisters did ${who(task.focal)} have? Count ${firstOf(task.focal)} too.`;
      return { text, hint: "Count everyone, also those who passed away.", type: "number", min: 1, value: 1, skip: "Nobody knows" };
    }
    if (task.t === "any" || task.t === "more") {
      const c = C(task.cid);
      const yes = task.t === "any" ? "Yes" : "Add another";
      const no = task.t === "any" ? "No" : "That's everyone";
      let text;
      if (task.what === "sib") {
        if (task.t === "any") text = isYou(task.focal) ? "Do you have brothers or sisters?" : `Did ${who(task.focal)} have brothers or sisters?`;
        else text = isYou(task.focal) ? "Do you have another brother or sister?" : `Did ${who(task.focal)} have another brother or sister?`;
      } else {
        text = task.t === "any"
          ? `Did ${who(c.a)} and ${firstOf(c.b)} have children together?`
          : `Did ${who(c.a)} and ${firstOf(c.b)} have another child?`;
      }
      return {
        text,
        hint: task.t === "any" ? "Include those who passed away." : "",
        type: "choice",
        choices: [
          { label: yes, value: "yes" },
          { label: no, value: "no" },
        ],
      };
    }
    if (task.t === "sibs") {
      const name = firstOf(task.focal);
      return {
        text: `How many brothers and sisters did ${who(task.focal)} have?`,
        hint: `Do not count ${name}, and count those who passed away.`,
        type: "number",
        min: 0,
        value: 0,
        skip: "Nobody knows",
      };
    }
    if (task.t === "sib") {
      const which = task.n > 1 ? ordinal(task.i) + " " : !task.n && task.i > 1 ? "next " : "";
      const text = isYou(task.focal)
        ? `What is the name of your ${which}brother or sister?`
        : `What is the name of the ${which}brother or sister of ${who(task.focal)}?`;
      return {
        text,
        hint: task.n > 1 ? `${task.i} of ${task.n}` : "",
        type: "name",
        last: surnameFrom(P(task.pid).parents),
        sex: ["Brother", "Sister"],
        skip: "Nobody knows",
      };
    }
    if (task.t === "spouse" && task.pid === state.root) {
      return { text: "Do you have a partner?", hint: "Married or not. Their name, or No one.", type: "name", last: "", none: "No one", sex: ["Man", "Woman"], skip: true };
    }
    if (task.t === "spouse") {
      return { text: `Who did ${who(task.pid)} marry?`, hint: "", type: "name", last: "", none: "No one", sex: ["Man", "Woman"], skip: true };
    }
    if (task.t === "newPartner" && task.add) {
      const more = P(task.pid).families.length > 0;
      const text = isYou(task.pid)
        ? `What is the name of your ${more ? "other " : ""}partner?`
        : `What is the name of ${more ? "another" : "the"} partner of ${who(task.pid)}?`;
      return { text, hint: "Married or not, now or in the past.", type: "name", last: "", none: "Nobody", sex: ["Man", "Woman"], skip: true };
    }
    if (task.t === "newPartner") {
      const from = task.from ? C(task.from) : null;
      const ex = from ? (from.a === task.pid ? from.b : from.a) : null;
      const text = task.again
        ? `Did ${who(task.pid)} have another partner after that?`
        : `Did ${who(task.pid)} have a new partner after ${firstOf(ex)}?`;
      return { text, hint: "Married or not. Only someone they had children with or married.", type: "name", last: "", none: "Nobody", sex: ["Man", "Woman"], skip: true };
    }
    if (task.t === "kids") {
      const c = C(task.cid);
      return { text: `How many children did ${who(c.a)} and ${firstOf(c.b)} have together?`, hint: "", type: "number", min: 0, value: 0, skip: "Nobody knows" };
    }
    if (task.t === "kid") {
      const c = C(task.cid);
      const which = task.n > 1 ? ordinal(task.i) + " " : !task.n && task.i > 1 ? "next " : "";
      return {
        text: c.a === state.root
          ? `What is the name of your ${which}child with ${firstOf(c.b)}?`
          : `What is the name of the ${which}child of ${who(c.a)} and ${firstOf(c.b)}?`,
        hint: task.n > 1 ? `${task.i} of ${task.n}` : "",
        type: "name",
        last: surnameFrom(task.cid),
        sex: ["Son", "Daughter"],
        skip: "Nobody knows",
      };
    }
    if (task.t === "born") {
      const text = isYou(task.pid) ? "When were you born?" : `When was ${who(task.pid)} born?`;
      const hint = "Only the year is fine.";
      return { text, hint, type: "date", skip: "Nobody knows", phase: `Birthdays \u00b7 ${task.i} of ${task.n}` };
    }
    return { text: "", hint: "", type: "name" };
  }

  function currentFocus() {
    const task = state.queue[0];
    if (!task) return new Set();
    if (task.pid) return new Set([task.pid]);
    if (task.focal && task.t === "sibs") return new Set([task.focal]);
    if (task.cid) return new Set([C(task.cid).a, C(task.cid).b]);
    return new Set();
  }

  // ---------- layout ----------

  const GAP = 1.25;
  const KID_GAP = 1.1;

  function contour(nodes) {
    const rows = new Map();
    for (const n of nodes) {
      const r = rows.get(n.row);
      if (!r) rows.set(n.row, { l: n.x, r: n.x });
      else {
        r.l = Math.min(r.l, n.x);
        r.r = Math.max(r.r, n.x);
      }
    }
    return rows;
  }

  function shift(nodes, dx) {
    for (const n of nodes) n.x += dx;
    return nodes;
  }

  function clearance(left, right) {
    const L = contour(left);
    const R = contour(right);
    let dx = -Infinity;
    for (const [row, r] of R) {
      const l = L.get(row);
      if (l) dx = Math.max(dx, l.r + GAP - r.l);
    }
    if (dx === -Infinity) {
      const maxL = Math.max(...left.map((n) => n.x));
      const minR = Math.min(...right.map((n) => n.x));
      dx = maxL + GAP - minR;
    }
    return dx;
  }

  // moves a row of brothers and sisters so the middle of their own cards is at x,
  // partners standing beside them do not count
  function centerOn(nodes, ids, x) {
    const own = new Set(ids);
    const xs = nodes.filter((n) => own.has(n.id)).map((n) => n.x);
    return shift(nodes, x - (Math.min(...xs) + Math.max(...xs)) / 2);
  }

  // a person with their partners to one side (dir 1 right, -1 left), and all children below;
  // partners move further out until every couple's children fit centered under that couple's line
  function partnersBlock(id, couples, dir) {
    const p = P(id);
    const nodes = [{ id, x: 0, row: p.gen }];
    let below = [];
    let x = 0;
    for (const cid of couples) {
      const c = C(cid);
      x += dir * GAP;
      if (c.children.length) {
        // each child brings their own partners and children, so lay them out as whole blocks
        let row = [];
        for (const k of c.children) {
          const block = familyBlock(k);
          if (row.length) shift(block, clearance(row, block));
          row = row.concat(block);
        }
        centerOn(row, c.children, x - (dir * GAP) / 2);
        if (below.length) {
          const push = Math.max(0, dir > 0 ? clearance(below, row) : clearance(row, below));
          shift(row, dir * push);
          x += dir * push;
        }
        below = below.concat(row);
      }
      nodes.push({ id: c.a === id ? c.b : c.a, x, row: p.gen });
    }
    return nodes.concat(below);
  }

  function familyBlock(id) {
    return partnersBlock(id, sidePartners(id), 1);
  }

  function lineBlock(id, side) {
    return partnersBlock(id, sidePartners(id), side === "right" ? 1 : -1);
  }

  function siblingGroup(id, side) {
    const p = P(id);
    const sibs = p.parents ? C(p.parents).children.filter((c) => c !== id) : [];
    let order;
    if (side === "left") order = [...sibs, id];
    else if (side === "right") order = [id, ...sibs];
    else {
      const half = Math.floor(sibs.length / 2);
      order = [...sibs.slice(0, half), id, ...sibs.slice(half)];
    }
    let all = [];
    for (const s of order) {
      const block = s === id ? lineBlock(id, side) : familyBlock(s);
      if (all.length) shift(block, clearance(all, block));
      all = all.concat(block);
    }
    return centerOn(all, order, 0);
  }

  function ancestorBlock(id, side) {
    const p = P(id);
    const group = siblingGroup(id, side);
    if (!p.parents || !isLine(id) || C(p.parents).hidden) return group;

    const c = C(p.parents);
    const dad = ancestorBlock(c.a, "left");
    const mom = ancestorBlock(c.b, "right");
    shift(dad, -dad.find((n) => n.id === c.a).x);
    shift(mom, -mom.find((n) => n.id === c.b).x);

    const G = contour(group);
    const D = contour(dad);
    const M = contour(mom);

    let spread = 0;
    for (const [row, d] of D) {
      const g = G.get(row);
      if (g) spread = Math.max(spread, d.r + GAP - g.l - 0.5);
    }
    for (const [row, m] of M) {
      const g = G.get(row);
      if (g) spread = Math.max(spread, g.r + GAP - m.l - 0.5);
    }
    let need = 0;
    for (const [row, d] of D) {
      const m = M.get(row);
      if (m) need = Math.max(need, d.r - m.l + GAP);
    }
    spread = Math.max(spread, (need - 1) / 2);

    shift(dad, -0.5 - spread);
    shift(mom, 0.5 + spread);
    return group.concat(dad, mom);
  }

  // ---------- drawing ----------

  const SVG = "http://www.w3.org/2000/svg";
  const UNIT = 158;
  const CARD_W = 142;
  const CARD_H = 72;
  const ROW_H = 210;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function clip(text, max) {
    return text.length > max ? text.slice(0, max - 1) + "\u2026" : text;
  }

  const STEP = 0.15;

  function nameLines(id) {
    const p = P(id);
    const full = nameOf(id);
    if (full.length <= 17 || !known(id)) return [full];
    const nick = p.nick ? "\u201c" + p.nick + "\u201d" : "";
    const upper = [p.first, nick].filter(Boolean).join(" ");
    const lower = [p.last, marriedName(id)].filter(Boolean).join(" ");
    return upper && lower ? [upper, lower] : [full];
  }

  function drawTree(stage, opts) {
    const nodes = ancestorBlock(state.root, "root");
    const pos = new Map(nodes.map((n) => [n.id, n]));
    const top = Math.max(...nodes.map((n) => n.row));
    const bottom = Math.min(...nodes.map((n) => n.row));
    const X = (id) => pos.get(id).x * UNIT;
    const Y = (id) => (top - pos.get(id).row) * ROW_H;
    const focus = opts.focus || new Set();

    // first draw on a stage grows the whole tree from the bottom up,
    // after that only what is new gets revealed
    const before = stage.seen;
    const seen = new Map();
    const delayFor = (row) => (before ? 0 : (row - bottom) * STEP);

    stage.innerHTML = "";
    const svg = el("svg", { xmlns: SVG }, stage);
    const world = el("g", {}, svg);
    const lines = el("g", {}, world);
    const cards = el("g", {}, world);

    function line(tag, key, attrs, row, cls) {
      const isNew = !before || !before.has(key);
      seen.set(key, true);
      const e = el(tag, { ...attrs, class: cls }, fam);
      if (isNew) {
        if (!cls.includes("apart")) e.setAttribute("pathLength", 1);
        e.classList.add(cls.includes("apart") ? "fade" : "grow");
        e.style.setProperty("--d", Math.max(0, delayFor(row) - 0.1) + "s");
      }
      return e;
    }

    function plus(parent, x, y, data, label) {
      const g = el("g", { class: "plus", transform: `translate(${x} ${y})`, ...data }, parent);
      el("circle", { r: 9 }, g);
      el("path", { d: "M-4.5 0H4.5M0 -4.5V4.5" }, g);
      el("title", {}, g).textContent = label;
    }

    // every family gets its own group: a plus shows on hover or after a click on its lines
    let fam = lines;
    const addFamily = (c, at, what) => {
      // invisible wide copies of the lines make thin lines easy to point at
      for (const p of [...fam.children]) {
        const hit = p.cloneNode(false);
        hit.setAttribute("class", "hit");
        hit.removeAttribute("pathLength");
        hit.removeAttribute("style");
        fam.insertBefore(hit, fam.firstChild);
      }
      plus(fam, at.x, at.y, { "data-cid": c.id, "data-what": what, "data-focal": at.focal || "" }, what === "sib" ? "Add a brother or sister" : "Add a child");
    };

    for (const c of Object.values(state.couples)) {
      fam = el("g", { class: "family" }, lines);
      if (c.hidden) {
        // siblings of the oldest generation share a bar without parents above it
        const kids = c.children.filter((k) => pos.has(k));
        if (kids.length < 2) continue;
        const xs = kids.map(X);
        const kidTop = Y(kids[0]) - CARD_H / 2;
        const barY = kidTop - (ROW_H - CARD_H) / 2;
        const row = pos.get(kids[0]).row;
        line("path", "h" + c.id + ":" + kids.length, { d: `M${Math.min(...xs)} ${barY} H${Math.max(...xs)}` }, row, "branch");
        kids.forEach((k, i) => line("path", "k" + c.id + ":" + k, { d: `M${xs[i]} ${barY} V${kidTop}` }, row, "branch"));
        addFamily(c, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: barY, focal: kids[0] }, "sib");
        continue;
      }
      if (!pos.has(c.a) || !pos.has(c.b)) continue;
      const y = Y(c.a);
      const row = pos.get(c.a).row;
      const what = isLineCouple(c.id) ? "sib" : "kid";
      // c.a is the person, c.b the partner; the latest partner stands next to the person,
      // every earlier one gets a bracket of their own over the cards in between
      const others = sidePartners(c.a).filter((cid) => pos.has(C(cid).b));
      const turn = Math.max(0, others.indexOf(c.id));
      const far = what === "kid" && turn > 0;
      const dir = X(c.b) > X(c.a) ? 1 : -1;
      // where the children's line leaves the couple's line: the gap beside the partner's card
      const mid = far ? X(c.b) - (dir * GAP * UNIT) / 2 : (X(c.a) + X(c.b)) / 2;
      const former = isFormer(c);
      const cls = "marriage" + (former ? " apart" : "");
      const key = "m" + c.id + (former ? "x" : "");
      const cardTop = y - CARD_H / 2;
      const spread = Math.max(1, others.length - 2);
      const bracketY = cardTop - 22 - (turn - 1) * Math.min(12, 32 / spread);
      if (far) {
        const from = X(c.a) + dir * (54 - (turn - 1) * Math.min(14, 40 / spread));
        line("path", key, { d: `M${from} ${cardTop} V${bracketY} H${X(c.b)} V${cardTop}`, fill: "none" }, row, cls);
      } else {
        const left = X(c.a) < X(c.b) ? c.a : c.b;
        const right = left === c.a ? c.b : c.a;
        line("line", key, { x1: X(left) + CARD_W / 2, y1: y, x2: X(right) - CARD_W / 2, y2: y }, row, cls);
      }

      const kids = c.children.filter((k) => pos.has(k));
      if (!kids.length) {
        if (what === "kid") addFamily(c, { x: mid, y: far ? bracketY : y }, what);
        continue;
      }
      const kidTop = Y(kids[0]) - CARD_H / 2;
      const barY = (y + kidTop) / 2;
      const xs = kids.map(X);
      const lo = Math.min(mid, ...xs);
      const hi = Math.max(mid, ...xs);
      line("path", "s" + c.id + ":" + kids.length, { d: `M${mid} ${far ? bracketY : y} V${barY}` }, row, "branch");
      if (hi > lo) {
        line("path", "bl" + c.id + ":" + kids.length, { d: `M${mid} ${barY} H${lo}` }, row, "branch");
        line("path", "br" + c.id + ":" + kids.length, { d: `M${mid} ${barY} H${hi}` }, row, "branch");
      }
      kids.forEach((k, i) => line("path", "k" + c.id + ":" + k, { d: `M${xs[i]} ${barY} V${kidTop}` }, pos.get(k).row, "branch"));
      addFamily(c, { x: mid, y: barY, focal: kids.find(isLine) || kids[0] }, what);
    }

    for (const n of nodes) {
      const p = P(n.id);
      const label = nameOf(n.id);
      const stamp = label + "|" + p.nick + "|" + yearsOf(n.id) + "|" + p.sex;
      const cls = ["person", p.kind];
      if (!known(n.id) && !p.unknown) cls.push("pending");
      if (p.unknown) cls.push("unknown");
      if (focus.has(n.id)) cls.push("current");

      const was = before ? before.get(n.id) : undefined;
      if (was === undefined) cls.push("reveal");
      else if (was !== stamp) cls.push("renamed");
      seen.set(n.id, stamp);

      const g = el("g", { class: cls.join(" "), transform: `translate(${X(n.id)} ${Y(n.id)})` }, cards);
      g.dataset.id = n.id;
      g.style.setProperty("--d", delayFor(n.row) + "s");
      const body = el("g", { class: "body" }, g);
      el("rect", { x: -CARD_W / 2, y: -CARD_H / 2, width: CARD_W, height: CARD_H, rx: 9, pathLength: 1 }, body);
      const lines = nameLines(n.id);
      const top = lines.length === 2 ? -15 : -8;
      lines.forEach((text, i) => {
        const t = el("text", { class: "name", x: 0, y: top + i * 15, "text-anchor": "middle" }, body);
        t.textContent = clip(text, 26);
        if (text.length > 17) t.style.fontSize = Math.max(10.5, (14 * 17) / Math.min(text.length, 26)) + "px";
      });
      const relY = lines.length === 2 ? 15 : 9;
      const rel = el("text", { class: "rel", x: 0, y: relY, "text-anchor": "middle" }, body);
      rel.textContent = clip(shortRelation(n.id), 30);
      const mark = el("text", { class: "sex" + (p.sex ? "" : " unset") + (fixedSex(n.id) ? "" : " flip"), x: CARD_W / 2 - 9, y: -CARD_H / 2 + 15, "text-anchor": "middle" }, body);
      mark.textContent = p.sex === "M" ? "\u2642" : p.sex === "F" ? "\u2640" : "?";
      const years = yearsOf(n.id);
      if (years) el("text", { class: "dates", x: 0, y: relY + 14, "text-anchor": "middle" }, body).textContent = years;
      const title = el("title", {}, g);
      title.textContent = label + " \u00b7 " + relation(n.id);

      // pluses on the card itself: brothers and sisters on top, partners on the side they stand on
      if (canAddSibling(n.id)) plus(g, 0, -CARD_H / 2, { "data-sibling-of": n.id }, "Add a brother or sister");
      if (canAddPartner(n.id)) {
        const left = p.kind === "you" || (p.kind === "line" && p.path.endsWith("F"));
        plus(g, ((left ? -1 : 1) * CARD_W) / 2, 0, { "data-partner-of": n.id }, "Add a partner");
      }
    }
    stage.seen = seen;
    drawProgress(stage);

    svg.addEventListener("click", (e) => {
      if (svg.dataset.moved) return;
      const plus = e.target.closest(".plus");
      if (plus && plus.dataset.siblingOf) return addSibling(plus.dataset.siblingOf);
      if (plus && plus.dataset.partnerOf) return addPartner(plus.dataset.partnerOf);
      if (plus) return addMore(plus.dataset.cid, plus.dataset.what, plus.dataset.focal);
      const family = e.target.closest(".family");
      svg.querySelectorAll(".family.open").forEach((f) => f !== family && f.classList.remove("open"));
      if (family) {
        family.classList.toggle("open");
        return;
      }
      const g = e.target.closest(".person");
      if (!g || g.classList.contains("pending")) return;
      if (e.target.classList.contains("flip")) {
        const p = P(g.dataset.id);
        return applyEdit(g.dataset.id, { sex: p.sex === "M" ? "F" : "M" });
      }
      openEdit(g.dataset.id);
    });

    const xs = nodes.map((n) => X(n.id));
    const ys = nodes.map((n) => Y(n.id));
    const pad = 40;
    const box = {
      x: Math.min(...xs) - CARD_W / 2 - pad,
      // extra room on top for the line that joins the oldest brothers and sisters
      y: Math.min(...ys) - CARD_H / 2 - pad - 40,
      w: Math.max(...xs) - Math.min(...xs) + CARD_W + pad * 2,
      h: Math.max(...ys) - Math.min(...ys) + CARD_H + pad * 2 + 40,
    };
    const view = { ...(stage.lastBox || box) };
    const apply = () => svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    apply();
    if (stage.lastBox) glide(view, box, apply);
    stage.lastBox = box;

    enablePanZoom(svg, view, apply, box, nodes.map((n) => ({ x: X(n.id), y: Y(n.id) })));
    stage.fit = () => glide(view, box, apply);
    return svg;
  }

  // how much of the tree is filled in: name, surname, man or woman and birthday
  // for everyone in it; "nobody knows" counts as filled
  // rough family sizes, used to guess the people not asked about yet
  const SIBLINGS = 2;
  const MARRIED = 0.8;
  const CHILDREN = 2;
  const SIBLING_BLOCK = SIBLINGS * (1 + MARRIED * (1 + CHILDREN));

  function siblingsAsked(gen) {
    return gen < state.gens || (gen === state.gens && state.lateral);
  }

  // a direct ancestor who has not come up yet, with their own ancestors above
  function emptySlot(gen) {
    let n = 1 + (siblingsAsked(gen) ? SIBLING_BLOCK : 0);
    if (gen < state.gens) n += 2 * emptySlot(gen + 1);
    return n;
  }

  function stillToCome() {
    if (state.birthsAsked) return 0;
    let n = 0;
    for (const p of Object.values(state.people)) {
      if (isLine(p.id)) {
        const listed = p.parents && C(p.parents).listDone;
        if (siblingsAsked(p.gen) && !listed) n += SIBLING_BLOCK;
        if (!p.unknown && p.gen < state.gens && !p.parents) n += 2 * emptySlot(p.gen + 1);
      } else if (p.kind === "sib" && !p.unknown && !p.spouseAsked) {
        n += MARRIED * (1 + CHILDREN);
      } else if (p.kind === "spouse" && !C(p.families[0]).listDone) {
        n += CHILDREN;
      }
    }
    return n;
  }

  // filled in so far, out of the whole tree the chosen generations will make:
  // name, surname, man or woman and birthday for everyone, "nobody knows" counts as filled
  function completeness() {
    let have = 0;
    let total = stillToCome() * 4;
    for (const p of Object.values(state.people)) {
      if (p.kind === "hidden") continue;
      total += 4;
      if (p.first || p.unknown) have++;
      if (p.last || p.unknown) have++;
      if (p.sex) have++;
      if (p.born || p.bornUnknown || p.unknown) have++;
    }
    if (!total || !have) return 0;
    // never show 0% once anything is filled in, and only 100% when it really is
    return Math.min(have < total ? 99 : 100, Math.max(1, Math.round((have / total) * 100)));
  }

  function drawProgress(stage) {
    const pct = completeness();
    const box = document.createElement("div");
    box.className = "progress";
    box.innerHTML = `<span>Tree ${pct}% filled in</span><div class="track"><div class="fill"></div></div>`;
    stage.appendChild(box);
    const fill = box.querySelector(".fill");
    fill.style.width = (stage.lastPct || 0) + "%";
    requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = pct + "%")));
    stage.lastPct = pct;
  }

  // eases the camera to the new framing instead of jumping; a newer glide or a touch
  // replaces view.run, which ends this one
  function glide(view, target, apply) {
    const from = { ...view };
    const run = (view.run = {});
    const t0 = performance.now();
    const ms = 450;
    const tick = (now) => {
      if (view.run !== run) return;
      const t = Math.min(1, (now - t0) / ms);
      const k = 1 - Math.pow(1 - t, 3);
      for (const key of ["x", "y", "w", "h"]) view[key] = from[key] + (target[key] - from[key]) * k;
      apply();
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const CENTER_AFTER = 5000;

  // The groups of cards that fit whole in w by h. Each one is as many neighbouring rows
  // as fit, and as many cards next to each other in those rows as fit.
  function groupsThatFit(cards, w, h) {
    const rows = [...new Set(cards.map((c) => c.y))].sort((a, b) => a - b);
    const groups = [];
    for (let i = 0, lastRow = -1; i < rows.length; i++) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1] - rows[i] + CARD_H <= h) j++;
      if (j === lastRow) continue;
      lastRow = j;
      const inRows = cards.filter((c) => c.y >= rows[i] && c.y <= rows[j]).sort((a, b) => a.x - b.x);
      for (let k = 0, last = -1; k < inRows.length; k++) {
        let m = k;
        while (m + 1 < inRows.length && inRows[m + 1].x - inRows[k].x + CARD_W <= w) m++;
        if (m === last) continue;
        last = m;
        const group = inRows.slice(k, m + 1);
        const ys = group.map((c) => c.y);
        groups.push({ cards: group, x: (inRows[k].x + inRows[m].x) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
      }
    }
    return groups;
  }

  // box is the whole tree, cards are the middles of all cards
  function enablePanZoom(svg, view, apply, box, cards) {
    let drag = null;
    let timer = 0;
    let watched = null;
    const touches = new Map();

    const sizeNow = () => {
      const r = svg.getBoundingClientRect();
      return { left: r.left, top: r.top, w: r.width, h: r.height };
    };
    // screen pixels per tree unit; the viewBox is fitted whole and centered in the svg
    const scaleOf = (v, s) => Math.min(s.w / v.w, s.h / v.h);

    // min shows the whole tree. max shows one card: large enough to push the cards
    // around it off the screen, as long as the card itself still fits.
    function limits(s) {
      const fits = (pad) => Math.min(s.w / (CARD_W + pad), s.h / (CARD_H + pad));
      const alone = Math.max(s.w / (2 * GAP * UNIT - CARD_W), s.h / (2 * ROW_H - CARD_H));
      const min = scaleOf(box, s);
      return { min, max: Math.max(min, Math.min(fits(8), Math.max(fits(24), alone))) };
    }

    const middle = () => ({ x: view.x + view.w / 2, y: view.y + view.h / 2 });

    function look(x, y, scale, s) {
      const zoom = scale / scaleOf(box, s);
      view.w = box.w / zoom;
      view.h = box.h / zoom;
      view.x = x - view.w / 2;
      view.y = y - view.h / 2;
      apply();
    }

    // the whole tree, one card, or the nearest group of cards that fits, by zoom level
    function center() {
      timer = 0;
      const s = sizeNow();
      if (!svg.isConnected || !s.w || !s.h) return;
      const { min, max } = limits(s);
      const scale = scaleOf(view, s);
      if (scale <= min * 1.001) return glide(view, box, apply);
      const at = middle();
      const nearest = (list) => list.reduce((a, b) => (Math.hypot(b.x - at.x, b.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? b : a));
      let goal = nearest(cards);
      const groups = scale >= max * 0.999 ? [] : groupsThatFit(cards, s.w / scale - 8, s.h / scale - 8);
      if (groups.length) {
        goal = nearest(groups);
        // a group that is only part of a larger one gives way to the larger one
        for (;;) {
          const larger = groups.filter((g) => g.cards.length > goal.cards.length && goal.cards.every((c) => g.cards.includes(c)));
          if (!larger.length) break;
          goal = nearest(larger);
        }
      }
      glide(view, { x: goal.x - view.w / 2, y: goal.y - view.h / 2, w: view.w, h: view.h }, apply);
    }

    // turning the phone changes both limits, so the zoom is brought back between them
    function watchSize() {
      if (watched) return;
      watched = sizeNow();
      const observer = new ResizeObserver(() => {
        if (!svg.isConnected) return observer.disconnect();
        const s = sizeNow();
        if (!s.w || !s.h || (s.w === watched.w && s.h === watched.h)) return;
        const was = limits(watched);
        const now = limits(s);
        const scale = scaleOf(view, watched);
        watched = s;
        view.run = null;
        const at = middle();
        const next = scale <= was.min * 1.001 ? now.min : scale >= was.max * 0.999 ? now.max : Math.min(now.max, Math.max(now.min, scale));
        look(at.x, at.y, next, s);
        if (!timer && !touches.size) center();
      });
      observer.observe(svg);
    }

    const startDrag = (p, moved) => (drag = { x: p.x, y: p.y, vx: view.x, vy: view.y, moved });

    const pinchOf = () => {
      const [a, b] = [...touches.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) };
    };

    // the point of the tree between the fingers stays between them
    function pinch(before, after) {
      const s = sizeNow();
      const { min, max } = limits(s);
      const old = scaleOf(view, s);
      const scale = Math.min(max, Math.max(min, (old * after.d) / before.d));
      const at = middle();
      const cx = s.left + s.w / 2;
      const cy = s.top + s.h / 2;
      let x = at.x + (before.x - cx) / old - (after.x - cx) / scale;
      let y = at.y + (before.y - cy) / old - (after.y - cy) / scale;
      if (scale < old || scale === min) {
        // zooming out takes back whatever hangs outside the tree, so the smallest
        // zoom always ends on the whole tree
        const keep = scale > min ? (scale - min) / (old - min) : 0;
        const pull = (v, from, full) => {
          const room = (full * (1 - min / scale)) / 2;
          const mid = from + full / 2;
          const inside = Math.min(mid + room, Math.max(mid - room, v));
          return inside + (v - inside) * keep;
        };
        x = pull(x, box.x, box.w);
        y = pull(y, box.y, box.h);
      }
      look(x, y, scale, s);
    }

    svg.addEventListener("pointerdown", (e) => {
      clearTimeout(timer);
      timer = 0;
      if (e.pointerType !== "mouse") {
        view.run = null;
        watchSize();
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size > 1) {
          drag = null;
          svg.dataset.moved = "1";
          return;
        }
      }
      startDrag({ x: e.clientX, y: e.clientY }, false);
      svg.dataset.moved = "";
    });
    svg.addEventListener("pointermove", (e) => {
      const touch = touches.get(e.pointerId);
      if (touches.size > 1) {
        if (!touch) return;
        const before = pinchOf();
        touch.x = e.clientX;
        touch.y = e.clientY;
        pinch(before, pinchOf());
        return;
      }
      if (touch) {
        touch.x = e.clientX;
        touch.y = e.clientY;
      }
      if (!drag) return;
      const scale = 1 / scaleOf(view, sizeNow());
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) {
        drag.moved = true;
        svg.classList.add("dragging");
        svg.setPointerCapture(e.pointerId);
      }
      if (!drag.moved) return;
      view.x = drag.vx - dx * scale;
      view.y = drag.vy - dy * scale;
      apply();
    });
    const end = (e) => {
      const touched = touches.delete(e.pointerId);
      if (touches.size > 1) return;
      if (touches.size === 1) {
        // one finger lifted after a pinch: the other one goes on moving the tree
        startDrag([...touches.values()][0], true);
        return;
      }
      if (drag) svg.dataset.moved = drag.moved ? "1" : "";
      drag = null;
      svg.classList.remove("dragging");
      if (touched) {
        clearTimeout(timer);
        timer = setTimeout(center, CENTER_AFTER);
      }
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);

    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      clearTimeout(timer);
      timer = 0;
      const rect = svg.getBoundingClientRect();
      const factor = Math.exp(e.deltaY * 0.0015);
      const fx = (e.clientX - rect.left) / rect.width;
      const fy = (e.clientY - rect.top) / rect.height;
      const px = view.x + view.w * fx;
      const py = view.y + view.h * fy;
      view.w *= factor;
      view.h *= factor;
      view.x = px - view.w * fx;
      view.y = py - view.h * fy;
      apply();
    }, { passive: false });
  }

  // ---------- screens ----------

  function show(id) {
    for (const s of ["setup", "ask", "done"]) $(s).hidden = s !== id;
  }

  function buildGenPicker() {
    const slider = $("gens");
    slider.value = pickedGens;
    const sync = () => {
      pickedGens = parseInt(slider.value, 10);
      $("gensNum").textContent = pickedGens + (pickedGens === 1 ? " generation" : " generations");
      $("gensLabel").textContent = "back to your " + GEN_LABELS[pickedGens - 1].toLowerCase();
      slider.style.setProperty("--fill", ((pickedGens - 1) / 6) * 100 + "%");
    };
    slider.oninput = sync;
    sync();
  }

  function showSetup() {
    show("setup");
    buildGenPicker();
    $("resume").hidden = !state;
  }

  function button(label, cls, onclick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.onclick = onclick;
    $("qActions").appendChild(b);
    return b;
  }

  // the main buttons need a first name (or a year) before they light up
  function updateNext() {
    const q = describe(state.queue[0]);
    let ok = true;
    if (q.type === "name") ok = !!$("qFirst").value.trim();
    if (q.type === "date") ok = qDate.valid();
    if (q.type === "number") ok = $("qNum").value.trim() !== "";
    for (const b of $("qActions").querySelectorAll(".needs")) b.disabled = !ok;
  }

  function nameValue(sex) {
    return { first: $("qFirst").value.trim(), last: $("qLast").value.trim() || $("qLast").dataset.default || "", nick: $("qNick").value.trim(), sex };
  }

  function anchorOf(id) {
    const p = P(id);
    if (isLine(id)) return id;
    if (p.kind === "spouse") return anchorOf(C(p.families[0]).a);
    if (p.parents) {
      const c = C(p.parents);
      const line = c.children.find(isLine);
      return line || anchorOf(c.a);
    }
    return state.root;
  }

  function section(task) {
    if (task.t === "parent" && task.of === state.root) return "Your family";
    if (task.cid && C(task.cid).children.includes(state.root)) return "Your family";
    const id = task.pid || task.focal || (task.cid && C(task.cid).a) || state.root;
    const a = P(anchorOf(id));
    if (a.kind === "you") return "Your family";
    const side = a.path[0] === "F" ? "Father's side" : "Mother's side";
    const g = a.path.length;
    const level = g === 1 ? "Parents" : g === 2 ? "Grandparents" : greats(g - 2).replace(/^./, (s) => s.toUpperCase()) + "grandparents";
    return side + " \u00b7 " + level;
  }

  function showAsk() {
    if (state.done) return showDone();
    show("ask");
    const task = state.queue[0];
    const q = describe(task);
    $("qNo").textContent = task.revisit
      ? task.t === "born" ? "Birthdays \u00b7 second round" : "Second round"
      : q.phase || section(task);
    $("qHint").textContent = q.hint || "";
    $("qText").textContent = q.text;
    $("qBack").style.visibility = history.length ? "visible" : "hidden";

    $("qNameBox").hidden = q.type !== "name";
    $("qDate").hidden = q.type !== "date";
    $("qChips").hidden = q.type !== "number";
    $("qNum").hidden = true;
    $("qChoices").hidden = q.type !== "choice";
    $("qActions").innerHTML = "";

    if (q.type === "name") {
      $("qFirst").value = "";
      $("qLast").value = q.last || "";
      $("qLast").dataset.default = q.last || "";
      $("qNick").value = "";
      $("qNick").hidden = false;
      $("qNickOpen").hidden = true;
      if (q.none) button(q.none, "ghost", () => answer(null));
      if (q.sex) {
        // picking brother or sister is also the submit
        button(q.sex[0], "primary needs", () => answer(nameValue("M")));
        button(q.sex[1], "primary needs", () => answer(nameValue("F")));
      } else {
        button("Next", "primary needs", () => answer(nameValue(null)));
      }
      $("qFirst").focus();
    } else if (q.type === "date") {
      qDate.set(null);
      button("Next", "primary needs", () => answer(qDate.get()));
      qDate.inputs[2].focus();
    } else if (q.type === "number") {
      $("qChips").innerHTML = "";
      for (let n = q.min; n < q.min + 9; n++) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = n;
        b.onclick = () => answer(n);
        $("qChips").appendChild(b);
      }
      const more = document.createElement("button");
      more.type = "button";
      more.textContent = q.min + 9 + "+";
      more.onclick = () => {
        $("qChips").hidden = true;
        $("qNum").hidden = false;
        $("qNum").min = q.min;
        $("qNum").value = q.min + 9;
        button("Next", "primary needs", () => answer(Math.min(30, Math.max(q.min, parseInt($("qNum").value, 10) || q.min))));
        $("qNum").focus();
        $("qNum").select();
        updateNext();
      };
      $("qChips").appendChild(more);
    } else {
      $("qChoices").innerHTML = "";
      for (const c of q.choices) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = c.label;
        b.onclick = () => answer(c.value);
        $("qChoices").appendChild(b);
      }
    }

    $("qSkip").hidden = task.t === "you" || q.type === "choice";
    $("qSkip").textContent = task.revisit ? "Nobody knows" : "Skip for now";
    updateNext();

    drawTree($("askStage"), { focus: currentFocus() });
  }

  function showDone() {
    show("done");
    drawTree($("doneStage"), {});
  }

  // Enter presses the main button, unless there is a choice between two
  function submit() {
    const main = $("qActions").querySelectorAll(".primary");
    if (main.length === 1 && !main[0].disabled) main[0].click();
  }

  // ---------- dates ----------

  function dateWidget(box) {
    box.innerHTML = "";
    const make = (placeholder, max) => {
      const input = document.createElement("input");
      input.className = "field";
      input.type = "number";
      input.placeholder = placeholder;
      input.min = 1;
      input.max = max;
      box.appendChild(input);
      return input;
    };
    const d = make("Day", 31);
    const m = make("Month", 12);
    const y = make("Year", 2100);
    return {
      inputs: [d, m, y],
      get() {
        const year = parseInt(y.value, 10);
        if (!year) return null;
        const out = { y: year };
        const month = parseInt(m.value, 10);
        const day = parseInt(d.value, 10);
        if (month >= 1 && month <= 12) out.m = month;
        if (out.m && day >= 1 && day <= 31) out.d = day;
        return out;
      },
      set(v) {
        d.value = (v && v.d) || "";
        m.value = (v && v.m) || "";
        y.value = (v && v.y) || "";
      },
      valid() {
        const year = parseInt(y.value, 10);
        return year >= 1000 && year <= new Date().getFullYear();
      },
    };
  }

  function yearsOf(id) {
    const p = P(id);
    const b = p.born && p.born.y;
    const d = p.died && p.died.y;
    if (b && d) return b + " \u2013 " + d;
    if (b) return "b. " + b;
    if (d) return "d. " + d;
    return "";
  }

  // ---------- editing a person ----------

  let editing = null;
  let editSex = null;

  function paintSex(box, sex) {
    for (const b of box.children) b.classList.toggle("on", b.dataset.sex === sex);
  }

  function openEdit(id) {
    const p = P(id);
    editing = id;
    editSex = p.sex;
    $("editRel").textContent = shortRelation(id);
    $("editTitle").textContent = nameOf(id);
    $("eFirst").value = p.first;
    $("eLast").value = p.last;
    $("eNick").value = p.nick || "";
    paintSex($("eSex"), editSex);
    for (const b of $("eSex").children) b.disabled = fixedSex(id);
    eBorn.set(p.born);
    eDied.set(p.died);
    $("edit").showModal();
    $("eFirst").focus();
  }

  function fixedSex(id) {
    return P(id).kind === "line";
  }

  function saveEdit() {
    const fields = {
      first: $("eFirst").value.trim(),
      last: $("eLast").value.trim(),
      nick: $("eNick").value.trim(),
      sex: editSex,
      born: eBorn.get(),
      died: eDied.get(),
    };
    fields.unknown = !(fields.first || fields.last);
    $("edit").close();
    applyEdit(editing, fields);
  }

  function applyEdit(id, fields) {
    Object.assign(P(id), fields);

    // keep the change when stepping back through earlier answers
    history = history.map((snap) => {
      const s = JSON.parse(snap);
      const p = s.people[id];
      if (p && (p.first || p.last || p.unknown)) Object.assign(p, fields);
      return JSON.stringify(s);
    });

    if (!state.done) settle();
    save();
    if (state.done) return showDone();
    const q = describe(state.queue[0]);
    $("qNo").textContent = q.phase || section(state.queue[0]);
    $("qText").textContent = q.text;
    $("qHint").textContent = q.hint || "";
    drawTree($("askStage"), { focus: currentFocus() });
  }

  // ---------- saving to a file ----------

  // One SVG file: the tree as a picture that opens in any browser, with the answers
  // packed inside it so the same file can be opened here again later.
  const EXPORT_STYLE = `
    .branch { fill: none; stroke: #a89c8e; stroke-width: 1.5; }
    .marriage { stroke: #3d5a4c; stroke-width: 2; }
    .marriage.apart { stroke-dasharray: 6 5; stroke: #a89c8e; }
    .person rect { fill: #fffdf9; stroke: #e4dbcf; stroke-width: 1.5; }
    .person.line rect { fill: #fbf7f0; stroke: #cfc3b3; }
    .person.you rect { fill: #e3ebe5; stroke: #3d5a4c; stroke-width: 2; }
    .person.pending rect { stroke-dasharray: .012 .0095; fill: none; }
    .person .name { font: 14px Georgia, serif; fill: #2b2622; }
    .person.pending .name, .person.unknown .name { fill: #7a7068; font-style: italic; }
    .person .rel, .person .dates { font: 11px system-ui, sans-serif; fill: #7a7068; }
    .person .sex { font: 14px system-ui, sans-serif; fill: #8f8274; }
  `;

  function encode(text) {
    return btoa(unescape(encodeURIComponent(text)));
  }

  function decode(text) {
    return decodeURIComponent(escape(atob(text)));
  }

  function saveFile() {
    const holder = document.createElement("div");
    const svg = drawTree(holder, {});
    for (const e of svg.querySelectorAll(".plus, .hit")) e.remove();
    for (const e of svg.querySelectorAll(".reveal, .renamed, .grow, .fade")) e.classList.remove("reveal", "renamed", "grow", "fade");
    for (const e of svg.querySelectorAll("[style]")) e.removeAttribute("style");
    const [x, y, w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
    svg.setAttribute("width", Math.round(w));
    svg.setAttribute("height", Math.round(h));

    const back = document.createElementNS(SVG, "rect");
    Object.entries({ x, y, width: w, height: h, fill: "#f6f1e9" }).forEach(([k, v]) => back.setAttribute(k, v));
    svg.insertBefore(back, svg.firstChild);
    const style = document.createElementNS(SVG, "style");
    style.textContent = EXPORT_STYLE;
    svg.insertBefore(style, svg.firstChild);
    const data = document.createElementNS(SVG, "metadata");
    data.id = "forebough-data";
    data.textContent = encode(JSON.stringify({ app: "ForeBough", version: 1, state }));
    svg.appendChild(data);

    const text = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
    const you = P(state.root);
    const name = ["ForeBough", you.last || you.first].filter(Boolean).join(" ") + ".svg";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function openFile(file) {
    file.text().then((text) => {
      const m = text.match(/<metadata[^>]*id="forebough-data"[^>]*>([^<]+)<\/metadata>/);
      let saved = null;
      try {
        saved = m && JSON.parse(decode(m[1].trim()));
      } catch (e) {}
      if (!saved || !saved.state || !saved.state.people) {
        window.alert("This file has no ForeBough tree in it.");
        return;
      }
      if (state && !window.confirm("Open this tree? The tree you have now is replaced.")) return;
      state = saved.state;
      history = [];
      save();
      state.done ? showDone() : showAsk();
    });
  }

  // ---------- storage ----------

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ state, history }));
    } catch (e) {}
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE) || localStorage.getItem(OLD_STORE);
      if (!raw) return;
      const saved = JSON.parse(raw);
      state = saved.state;
      history = saved.history || [];
    } catch (e) {
      state = null;
    }
  }

  function restart() {
    if (!window.confirm("Start over? Your answers will be cleared.")) return;
    state = null;
    history = [];
    try {
      localStorage.removeItem(STORE);
    } catch (e) {}
    showSetup();
  }

  // ---------- wiring ----------

  const qDate = dateWidget($("qDate"));
  const eBorn = dateWidget($("eBorn"));
  const eDied = dateWidget($("eDied"));
  for (const input of qDate.inputs) input.oninput = updateNext;
  for (const b of $("eSex").children) b.onclick = () => paintSex($("eSex"), (editSex = b.dataset.sex));
  $("eCancel").onclick = () => $("edit").close();
  $("editForm").onsubmit = (e) => {
    e.preventDefault();
    saveEdit();
  };

  let pickedOrder = "layers";
  const ORDER_HINTS = {
    layers: "Goes up one generation at a time, on both sides.",
    F: "Finishes your father's family first, then your mother's.",
    M: "Finishes your mother's family first, then your father's.",
  };
  function paintOrder() {
    for (const b of $("order").children) b.classList.toggle("on", b.dataset.order === pickedOrder);
    $("orderHint").textContent = ORDER_HINTS[pickedOrder];
  }
  for (const b of $("order").children) b.onclick = () => ((pickedOrder = b.dataset.order), paintOrder());
  paintOrder();
  let pickedLateral = true;
  function paintLateral() {
    for (const b of $("lateral").children) b.classList.toggle("on", (b.dataset.lateral === "1") === pickedLateral);
    $("lateralHint").textContent = pickedLateral
      ? "Also asks about the brothers and sisters of your oldest generation, with their partners and children."
      : "Stops at the oldest couples, without their brothers and sisters.";
  }
  for (const b of $("lateral").children) b.onclick = () => ((pickedLateral = b.dataset.lateral === "1"), paintLateral());
  paintLateral();
  $("begin").onclick = () => start(pickedGens, pickedLateral, pickedOrder);
  $("resume").onclick = () => (state.done ? showDone() : showAsk());
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || $("ask").hidden || $("edit").open) return;
    if (e.target.tagName === "BUTTON") return;
    if ($("qChoices").hidden || !$("qChoices").firstChild) return;
    e.preventDefault();
    $("qChoices").firstChild.click();
  });

  // the form has no submit button any more, so Enter is handled by hand
  $("qForm").onsubmit = (e) => e.preventDefault();
  $("qForm").onkeydown = (e) => {
    // a button picked with Tab answers with its own Enter, like a click
    if (e.key !== "Enter" || e.target.tagName === "BUTTON") return;
    e.preventDefault();
    e.stopPropagation();
    submit();
  };
  // an emptied surname goes back to the father's one when you leave the field
  $("qLast").onblur = () => {
    if (!$("qLast").value.trim()) $("qLast").value = $("qLast").dataset.default || "";
  };
  $("qNickOpen").onclick = () => {
    $("qNickOpen").hidden = true;
    $("qNick").hidden = false;
    $("qNick").focus();
  };
  $("qFirst").oninput = updateNext;
  $("qNum").oninput = updateNext;
  $("qSkip").onclick = () => {
    const task = state.queue[0];
    if (!task.revisit) return later();
    const q = describe(task);
    answer(q.type === "number" ? q.min : null);
  };
  $("qBack").onclick = back;
  $("restartAsk").onclick = restart;
  $("saveAsk").onclick = saveFile;
  $("doneSave").onclick = saveFile;
  $("openFile").onclick = () => $("fileInput").click();
  $("fileInput").onchange = () => {
    const file = $("fileInput").files[0];
    $("fileInput").value = "";
    if (file) openFile(file);
  };
  $("doneRestart").onclick = restart;
  $("doneBack").onclick = back;
  $("doneFit").onclick = () => $("doneStage").fit && $("doneStage").fit();
  $("donePrint").onclick = () => {
    $("doneStage").fit && $("doneStage").fit();
    window.print();
  };

  load();
  showSetup();
})();
