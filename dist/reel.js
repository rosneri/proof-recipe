import { Film } from "./film.js";
/** A page used for less than this is not worth a cut, unless something was said over it. */
const glance = 250;
export class Reel {
    path;
    leaves = [];
    cuts = [];
    /** Per actor, the page they used last. */
    lastOf = new Map();
    last;
    /** `path` names the file of the n-th page's recording. */
    constructor(path) {
        this.path = path;
    }
    add(actor, page, filmed) {
        const index = this.leaves.length;
        const nth = this.leaves.filter((each) => each.actor === actor).length + 1;
        const film = filmed && new Film(page, this.path(index), filmed.size);
        this.leaves.push({ page, actor, label: nth === 1 ? actor : `${actor}, window ${nth}`, openedAt: Date.now(), ...(film && { film }) });
        page.on("close", () => this.closed(index));
        return index;
    }
    film(index) {
        return this.leaves[index]?.film;
    }
    indexOf(page) {
        const at = this.leaves.findIndex((each) => each.page === page);
        return at === -1 ? undefined : at;
    }
    pageAt(index) {
        const page = index === undefined ? undefined : this.leaves[index]?.page;
        return page && !page.isClosed() ? page : undefined;
    }
    /** The page in use now, or the one `actor` used last. */
    current(actor) {
        if (actor !== undefined)
            return this.lastOf.get(actor) ?? this.firstOf(actor);
        return this.last ?? (this.leaves.length > 0 ? 0 : undefined);
    }
    firstOf(actor) {
        const at = this.leaves.findIndex((each) => each.actor === actor);
        return at === -1 ? undefined : at;
    }
    /** A page is being used. `cut` when the viewer should see it from now on. */
    use(index, cut) {
        this.last = index;
        this.lastOf.set(this.leaves[index].actor, index);
        if (cut)
            this.cut(index);
    }
    cut(index) {
        if (this.cuts.at(-1)?.page !== index)
            this.cuts.push({ ms: Date.now(), page: index });
    }
    /** The window is gone: what is left to see is the page its actor was on before it. */
    closed(index) {
        const { actor } = this.leaves[index];
        const before = [...this.cuts.map((each) => each.page), this.firstOf(actor) ?? index]
            .reverse()
            .find((each) => each !== index && this.leaves[each]?.actor === actor && this.pageAt(each) !== undefined) ?? index;
        if (this.lastOf.get(actor) === index)
            this.lastOf.set(actor, before);
        if (this.last === index)
            this.last = before;
        if (this.cuts.at(-1)?.page === index)
            this.cut(before);
    }
    /** The start of the earliest recording: second 0. */
    zero() {
        const starts = this.leaves.flatMap((each) => (each.film?.startedAt === undefined ? [] : [each.film.startedAt]));
        return starts.length > 0 ? Math.min(...starts) : undefined;
    }
    async stop() {
        await Promise.all(this.leaves.map((each) => each.film?.stop()));
    }
    clips(seconds, fileOf) {
        return this.leaves.map(({ actor, label, film, openedAt }, index) => {
            const started = film?.startedAt;
            const missing = film?.missing ?? (film && started === undefined ? "It closed, or the proof ended, before it had anything to show." : undefined);
            return {
                actor,
                label,
                from: seconds(started ?? openedAt),
                ...(film?.endedAt !== undefined && { until: seconds(film.endedAt) }),
                ...(missing !== undefined ? { missing } : film && { file: fileOf(index) }),
            };
        });
    }
    /** The cuts worth making, given the moments something was said and on which page. */
    settled(seconds, shown, said) {
        const kept = [];
        const opening = this.firstOf(shown);
        const from = opening === undefined ? undefined : this.leaves[opening].film?.startedAt;
        // The video begins with the actor it is about, until someone else acts.
        if (opening !== undefined && from !== undefined && from + glance < (this.cuts[0]?.ms ?? Number.POSITIVE_INFINITY))
            kept.push({ ms: from, page: opening });
        this.cuts.forEach((cut, index) => {
            const next = this.cuts[index + 1]?.ms ?? Number.POSITIVE_INFINITY;
            const spoken = said.some((each) => each.page === cut.page && each.ms >= cut.ms && each.ms <= next);
            if (next - cut.ms < glance && !spoken)
                return;
            // A page that is still loading has no picture yet: stay on the one before until it has, or
            // until something is said about it.
            const first = said.find((each) => each.page === cut.page && each.ms >= cut.ms && each.ms <= next)?.ms ?? Number.POSITIVE_INFINITY;
            const from = Math.min(Math.max(cut.ms, this.leaves[cut.page]?.film?.startedAt ?? cut.ms), first);
            if (from >= next)
                return;
            if (kept.at(-1)?.page !== cut.page)
                kept.push({ ms: from, page: cut.page });
        });
        return kept.map(({ ms, page }, index) => ({ at: index === 0 ? 0 : seconds(ms), page }));
    }
}
