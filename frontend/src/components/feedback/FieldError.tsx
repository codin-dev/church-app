export function FieldError({ id, message }: { id?: string; message: string }) {
  return <p id={id} role="alert" className="mt-2 text-sm font-medium text-red-700 empty:hidden">{message}</p>;
}
