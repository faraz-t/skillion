"use client";

import { useEffect } from "react";
import { driver } from "driver.js";

const TOUR_STORAGE_KEY = "skillion-intro-tour-complete";

export function IntroTour({ ready, replayKey }: { ready: boolean; replayKey: number }) {
  useEffect(() => {
    if (!ready) return;

    try {
      if (replayKey > 0) {
        localStorage.setItem(TOUR_STORAGE_KEY, "false");
      } else if (localStorage.getItem(TOUR_STORAGE_KEY) === "true") {
        return;
      }
    } catch (error) {
      console.error("Could not access the introduction tour state.", error);
    }

    let cleaningUp = false;
    const tour = driver({
      showProgress: true,
      nextBtnText: "Next",
      prevBtnText: "Back",
      doneBtnText: "Done",
      overlayClickBehavior: "close",
      onPopoverRender: (popover) => {
        popover.description.style.whiteSpace = "pre-line";
      },
      steps: [
        {
          element: ".brand-line",
          popover: {
            title: "Welcome!",
            description: "Skillion is a portmanteau of \"skill\" and \"million\".\n\nIt's a daily challenge of skill-based minigames, where you'll try to get up to 1,000,000 points.",
            side: "bottom",
          },
        },
        {
          element: ".tour-games-target",
          popover: {
            title: "Games",
            description: "You'll play up to 25 minigames on this grid.\nThey test skills like reaction time, memory, and pattern recognition.",
            side: "bottom",
          },
        },
        {
          element: ".tour-locks-target",
          popover: {
            title: "Row Locks",
            description: "Score enough points to unlock each row.\nSome days you might only unlock a couple, or none at all, so don't get discouraged!",
            side: "right",
          },
        },
        {
          element: '[aria-label="Patch notes"]',
          popover: {
            title: "Patch Notes",
            description: "Come back here to see what's new and what has changed.",
            side: "top",
          },
        },
        {
          element: '[aria-label="Info"]',
          popover: {
            title: "Info",
            description: "Learn more about Skillion and its creators, or give feedback and ideas.",
            side: "top",
          },
        },
        {
          element: ".game-meta",
          popover: {
            title: "Daily Game",
            description: "Many of the minigames are challenging, but they've been designed so you can improve with practice.\n\nWe hope you join us again tomorrow (and the next day too!)",
            side: "bottom",
          },
        },
      ],
      onDestroyed: () => {
        if (cleaningUp) return;
        try {
          localStorage.setItem(TOUR_STORAGE_KEY, "true");
        } catch (error) {
          console.error("Could not save the introduction tour state.", error);
        }
      },
    });

    tour.drive();
    return () => {
      cleaningUp = true;
      tour.destroy();
    };
  }, [ready, replayKey]);

  return null;
}
