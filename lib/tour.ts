// The first-sign-in tour: approved by Chirag 2026-12-01, live for every client.
// Coach preview: /coach/tour-preview. Set TOUR_LIVE to false to hide it again
// (it then shows only to clients named "Test Client").
export const TOUR_LIVE = true;

export const tourOn = (clientName: string) => TOUR_LIVE || clientName.trim().toLowerCase().startsWith("test client");
