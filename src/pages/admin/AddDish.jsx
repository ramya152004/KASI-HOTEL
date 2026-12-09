import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import DishForm from "../../components/admin/DishForm";
import { addDish } from "../../store/slices/productSlice";
import { Toast } from "../../utils/alerts";

function AddDish() {
  var dispatch = useDispatch();
  var navigate = useNavigate();

  var addNow = async (newobj) => {
    try {
      await dispatch(addDish(newobj)).unwrap();
      Toast.fire({ icon: "success", title: "Dish added" });
      navigate("/admin");
    } catch (error) {
      Toast.fire({ icon: "error", title: error.message || error });
    }
  };

  return (
    <DishForm
      title="Add a dish"
      buttonText="Add dish"
      initial={{}}
      onSave={addNow}
    />
  );
}
export default AddDish;
