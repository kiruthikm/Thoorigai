/** Goes to another page in place of this one, so that Back does not return to a page that leaves by itself. */
export const leaveFor = (url: string) => window.location.replace(url)
