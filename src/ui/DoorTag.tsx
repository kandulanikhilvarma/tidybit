import { addAfterEffect } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { usePanel, type Stage } from '../app/stage';
import { doorsOf, gapTo, nearestDoor, wayTo } from '../game/house';
import { PLACE_NAMES, type Place } from '../game/places';
import { loadRoom, useRooms } from '../world/rooms';

/** Metres from a door at which it says where it leads. */
const NEAR = 1.9;
const ABOVE_DOOR = 2.12;
const MARGIN = 10;
/** Room for the bar at the top of the page. */
const TOP = 130;

/** A paper tag over a door: where it leads, that the room is on its way, or that it did not come and can be tried again. */
export function DoorTag({ stage }: { stage: Stage }) {
  const tag = useRef<HTMLDivElement>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [shown, setShown] = useState(false);
  const state = useRooms((rooms) => (to ? rooms[to] : 'away'));

  useEffect(() => {
    const point = new Vector3();
    // Runs once the frame is drawn, so the tag and the picture agree on where the camera is.
    return addAfterEffect(() => {
      const { camera, errand, motion } = stage;
      const { awake, crossing, place, time } = usePanel.getState();
      if (!tag.current || !camera) return;
      const next = errand?.heading && wayTo(place, errand.heading.to)?.[0];
      const door = next ? doorsOf(place).find((door) => door.to === next)! : nearestDoor(place, motion);
      const show = awake && time === 'day' && !crossing && door !== null && (Boolean(next) || gapTo(door, motion) < NEAR);
      setShown(show);
      if (!show) return;
      setTo(door.to);
      const { innerWidth: width, innerHeight: height } = window;
      point.set(door.x, ABOVE_DOOR, door.z).project(camera);
      const half = tag.current.offsetWidth / 2 + MARGIN;
      tag.current.style.left = `${Math.min(Math.max(((point.x + 1) / 2) * width, half), width - half)}px`;
      tag.current.style.top = `${Math.max(((1 - point.y) / 2) * height, TOP)}px`;
    });
  }, [stage]);

  const name = to && PLACE_NAMES[to];
  return (
    <div ref={tag} className="tag door" data-shown={shown} role={state === 'failed' && shown ? 'alert' : undefined}>
      {name && (state === 'failed' ? (
        <>
          The {name} did not open. <button type="button" onClick={() => void loadRoom(to)}>Try again</button>
        </>
      ) : state === 'loading' ? `Opening the ${name}` : `To the ${name}`)}
    </div>
  );
}
