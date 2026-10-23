import { RouterProvider,  } from "react-router-dom";
import { router } from "../src/routes/index";
import ToastHost from "./components/ToastHost";

export default function App() {
  return (
    <>
      <RouterProvider router={router}/>
      {/* One toast stack for the whole app - mounted here so every route
          shares it, and it renders in a portal above the dialogs. */}
      <ToastHost />
    </>
  )}
