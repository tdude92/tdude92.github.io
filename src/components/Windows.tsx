import { useContext } from "react";
import FileExplorer from "./FileExplorer";
import Terminal from "./Terminal";
import WebWindow from "./WebWindow";
import { WindowContext } from "./WindowManager";

export default function Windows() {
  const { windows } = useContext(WindowContext);
  return (
    <>
      {windows.map((state) => {
        switch (state.kind) {
          case "terminal":
            return <Terminal key={state.id} state={state} />;
          case "explorer":
            return <FileExplorer key={state.id} state={state} />;
          case "web":
            return <WebWindow key={state.id} state={state} />;
        }
      })}
    </>
  );
}
