---------------------------- MODULE RoomState ----------------------------
EXTENDS Naturals, FiniteSets

\* npx tla tests/RoomState.tla -config tests/RoomState.cfg -noTE
\* Diagnostic slices: copy cfg and change "all" to "meta" (roster/GM),
\* "dyno" (pokes/pits), or "arm" (lesson 0 and representative costs).
\* To see the later arm failure, select InvNoArmTrap alone in that copy:
\* otherwise the checker stops first at the earlier budget decrease.
CONSTANT Mode
Players == {"p1", "p2"}
Lessons == 0..7
Phases == {"LOBBY", "RECAP_QUIZ", "GARAGE_DYNO", "RACE_HEAT",
           "ABSTRACTION_REPLAY", "PODIUM"}
Fresh == [phase |-> "LOBBY", heat |-> 1, lessonIndex |-> 0,
          lessonRung |-> 0, lessonSubBeat |-> 0, lessonRevealed |-> FALSE]
\* Correct and answered sets abstract option IDs. Cost 9 is DEFAULT_BUILD;
\* heavy instead of rigid costs 11. Non-direct costs range from 1 to 22.
NewPlayer == [present |-> TRUE, answered |-> {}, correct |-> {}, budget |-> 10,
              cost |-> 9, direct |-> FALSE, armed |-> FALSE, left |-> 3, pins |-> 0]
Empty == [p \in Players |-> [NewPlayer EXCEPT !.present = FALSE]]
VARIABLES meta, rows, joined, pending, gm, queue, snapshot, decreased
Init == /\ meta = Fresh /\ rows = Empty /\ joined = {}
        /\ pending = Empty /\ gm = "idle" /\ queue = {} /\ snapshot = Empty
        /\ decreased = FALSE

\* One outstanding HGETALL -> HSET per player; GM can overwrite a row
\* from a stale pit snapshot. TTL, bots and non-gameplay fields omitted.
Read(p, value) ==
    /\ gm # "deleted" /\ ~pending[p].present
    /\ pending' = [pending EXCEPT ![p] = value]
    /\ UNCHANGED <<meta, rows, joined, gm, queue, snapshot, decreased>>

Quiz(p, i, right) ==
    LET r == rows[p]
        c == IF right THEN r.correct \cup {i} ELSE r.correct \ {i}
    IN /\ meta.phase = "RECAP_QUIZ" =>
              (meta.lessonIndex = i /\ meta.lessonRung = 2 /\
               ~meta.lessonRevealed /\ i \notin r.answered)
       /\ Read(p, [r EXCEPT !.answered = @ \cup {i}, !.correct = c,
                            !.budget = 10 + Cardinality(c)])

Build(p, cost, direct, arm) ==
    LET r == rows[p]
        want == IF arm = "keep" THEN r.armed ELSE arm = "arm"
    IN Read(p, [r EXCEPT !.cost = cost, !.direct = direct,
                         !.armed = want /\ ~direct /\ cost <= r.budget])

Poke(p) ==
    /\ rows[p].left > 0
    \* Four represents all lengths >=4, retaining the first illegal value.
    /\ Read(p, [rows[p] EXCEPT !.left = @ - 1, !.pins = IF @ < 4 THEN @ + 1 ELSE 4])

PlayerRead(p) ==
    IF ~rows[p].present THEN Read(p, NewPlayer)
    ELSE \/ /\ Mode \in {"all","arm"}
            /\ \E i \in (IF Mode = "arm" THEN {0} ELSE Lessons), b \in BOOLEAN : Quiz(p,i,b)
         \/ /\ Mode \in {"all","arm"}
            /\ \E a \in {"arm","disarm","keep"} :
                 (Build(p,8,TRUE,a) \/
                  \E k \in (IF Mode = "arm" THEN {9,11,22} ELSE 1..22) : Build(p,k,FALSE,a))
         \/ /\ Mode \in {"all","dyno"} /\ Poke(p)

WritePlayer(p) ==
    /\ pending[p].present
    /\ rows' = [rows EXCEPT ![p] = pending[p]]
    /\ pending' = [pending EXCEPT ![p] = Empty[p]]
    /\ joined' = joined \cup {p}
    /\ decreased' = (rows[p].present /\ rows[p].budget > pending[p].budget)
    /\ UNCHANGED <<meta, gm, queue, snapshot>>

\* Single GM. Meta-only reads commute with player HSETs.
SetMeta(m) ==
    /\ meta' = m
    /\ UNCHANGED <<rows, joined, pending, gm, queue, snapshot, decreased>>
LessonActions ==
    \/ \E phase \in Phases : SetMeta([meta EXCEPT !.phase = phase])
    \/ \E i \in Lessons : SetMeta([meta EXCEPT !.lessonIndex = i, !.lessonRung = 0,
                                    !.lessonSubBeat = 0, !.lessonRevealed = FALSE])
    \/ \E r \in 0..3, b \in 0..1 :
         SetMeta([meta EXCEPT !.lessonRung = r, !.lessonSubBeat =
            IF b = 1 /\ (r = 0 \/ (r = 1 /\ meta.lessonIndex \in {0,4,7})) THEN 1 ELSE 0])
    \/ SetMeta([meta EXCEPT !.lessonRevealed = ~@])

StartPitStop ==
    /\ gm' = "pit" /\ snapshot' = rows
    /\ queue' = {p \in Players : rows[p].present}
    /\ UNCHANGED <<meta, rows, joined, pending, decreased>>
PitMeta ==
    /\ gm = "pit"
    /\ meta' = [meta EXCEPT !.heat = 2, !.phase = "GARAGE_DYNO"]
    /\ gm' = IF queue = {} THEN "idle" ELSE "flush"
    /\ UNCHANGED <<rows, joined, pending, queue, snapshot, decreased>>
PitWrite(p) ==
    /\ gm = "flush" /\ p \in queue
    /\ rows' = [rows EXCEPT ![p] = [snapshot[p] EXCEPT
                   !.left = IF @ < 2 THEN @ + 2 ELSE 3, !.armed = FALSE]]
    /\ queue' = queue \ {p}
    /\ gm' = IF queue = {p} THEN "idle" ELSE "flush"
    /\ snapshot' = [snapshot EXCEPT ![p] = Empty[p]]
    /\ decreased' = (rows[p].budget > snapshot[p].budget)
    /\ UNCHANGED <<meta, joined, pending>>

ResetRoom ==
    /\ gm' = "deleted" /\ rows' = Empty /\ joined' = {} /\ meta' = Fresh
    /\ decreased' = FALSE /\ UNCHANGED <<pending, queue, snapshot>>
RestoreMeta ==
    /\ gm = "deleted" /\ gm' = "idle" /\ meta' = Fresh
    /\ UNCHANGED <<rows, joined, pending, queue, snapshot, decreased>>
Next ==
    \/ \E p \in Players : PlayerRead(p) \/ WritePlayer(p) \/ PitWrite(p)
    \/ /\ gm = "idle"
       /\ (ResetRoom \/ StartPitStop \/ (Mode \in {"all","meta"} /\ LessonActions))
    \/ PitMeta
    \/ RestoreMeta

InvNoLostPlayer == \A p \in joined : rows[p].present
InvNoArmTrap == \A p \in Players : rows[p].armed =>
                    (~rows[p].direct /\ rows[p].cost <= rows[p].budget)
InvDynoBudget == \A p \in Players : rows[p].left \in 0..3 /\ rows[p].pins <= 3
InvSubBeatValid ==
    /\ meta.lessonIndex \in Lessons /\ meta.lessonRung \in 0..3
    /\ meta.lessonSubBeat \in (CASE meta.lessonRung = 0 -> {0,1}
        [] meta.lessonRung = 1 /\ meta.lessonIndex \in {0,4,7} -> {0,1}
        [] OTHER -> {0})
InvSponsorBudgetMonotonic ==
    /\ ~decreased
    /\ \A p \in Players : LET r == rows[p] IN
          r.budget \in 10..18 /\ r.correct \subseteq r.answered /\
          r.answered \subseteq Lessons /\ r.budget = 10 + Cardinality(r.correct)
=============================================================================
