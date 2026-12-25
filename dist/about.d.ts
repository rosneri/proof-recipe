/** What a run is about, in the words of whoever ran it: a title, and a link to the change or the ticket. */
export interface Link {
    href: string;
    /** Short enough to read: "acme/shop#812", "linear.app/shop/issue/SHOP-12". */
    text: string;
}
/** A link that may be shown. A player can come from anyone, so only an ordinary web address is one. */
export declare function linkOf(link: string | undefined): Link | undefined;
/** A title and a link as they are given, or a sentence about what is wrong with them. */
export declare function saidAbout({ title, link }: {
    title?: string | undefined;
    link?: string | undefined;
}): {
    title?: string;
    link?: string;
};
