import userEvent from "@testing-library/user-event";
import { customRender, screen } from "@/tests";
import { useModals, withModal } from "./index";

const LateRegistration = () => {
  const { openContextModal } = useModals();
  return (
    <button
      onClick={() => {
        const Late = withModal(
          ({ label }: { label: string }) => <p>{label}</p>,
          "late-registration-test",
        );
        openContextModal(Late, { label: "Loaded after startup" });
      }}
    >
      Open on demand
    </button>
  );
};

it("opens a dialog registered after the shell has mounted", async () => {
  customRender(<LateRegistration />);
  await userEvent.click(screen.getByText("Open on demand"));
  expect(await screen.findByText("Loaded after startup")).toBeInTheDocument();
});
