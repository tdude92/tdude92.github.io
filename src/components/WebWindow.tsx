import { useContext, useEffect, useRef } from "react";
import styled from "styled-components";
import Window from "@/components/Window";
import { WebWindowState, WindowContext } from "@/components/WindowManager";

const Frame = styled.iframe`
  display: block;
  flex: 1;
  min-height: 0;
  width: 100%;
  border: none;
  background-color: #000000;
`;

interface WebWindowProps {
  state: WebWindowState;
}

export default function WebWindow(props: WebWindowProps) {
  const { focusWindow } = useContext(WindowContext);
  const frame = useRef<HTMLIFrameElement>(null);
  const { id, app } = props.state;

  // Clicks inside the page never reach this document, so bring the window to
  // the front when the page takes focus instead.
  useEffect(() => {
    const onBlur = () => {
      if (document.activeElement === frame.current) {
        focusWindow(id);
      }
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [focusWindow, id]);

  return (
    <Window state={props.state} title={app.name}>
      <Frame
        ref={frame}
        src={app.url}
        title={app.name}
        allow="fullscreen; gamepad"
      />
    </Window>
  );
}
