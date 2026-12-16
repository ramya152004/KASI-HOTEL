import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { addRestaurant } from "../../store/slices/restaurantSlice";
import { Toast } from "../../utils/alerts";

const initialForm = {
  name: "",
  image: "",
  cuisines: "",
  rating: "4.5",
  deliveryTime: "30-35 mins",
  costForTwo: "300",
  area: "",
  address: "",
  pureVeg: false,
  serviceablePincodes: "",
  deliveryFee: "30",
  freeDeliveryAbove: "400",
  minOrder: "100",
};

function AddRestaurant() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleChange = (event) => {
    const { name, value, checked, type } = event.target;
    setForm({ ...form, [name]: type === "checkbox" ? checked : value });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const restaurant = {
      ...form,
      cuisines: form.cuisines
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      serviceablePincodes: form.serviceablePincodes
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    };
    for (const field of [
      "rating",
      "costForTwo",
      "deliveryFee",
      "freeDeliveryAbove",
      "minOrder",
    ]) {
      restaurant[field] = Number(form[field]);
    }

    setSaving(true);
    try {
      await dispatch(addRestaurant(restaurant)).unwrap();
      Toast.fire({ icon: "success", title: "Restaurant added" });
      navigate("/admin");
    } catch (requestError) {
      setError(requestError.message || requestError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="container py-4" style={{ maxWidth: "820px" }}>
      <h3 className="fw-bold mb-4">Add a restaurant</h3>
      <form className="summary" onSubmit={handleSubmit}>
        {error && <div className="alert alert-danger">{error}</div>}
        <div className="row g-3">
          <div className="col-md-6">
            <label htmlFor="name" className="form-label">Restaurant name</label>
            <input id="name" name="name" className="form-control" value={form.name} onChange={handleChange} required minLength={2} />
          </div>
          <div className="col-md-6">
            <label htmlFor="area" className="form-label">Area</label>
            <input id="area" name="area" className="form-control" value={form.area} onChange={handleChange} required />
          </div>
          <div className="col-12">
            <label htmlFor="image" className="form-label">Image link</label>
            <input id="image" name="image" type="url" className="form-control" value={form.image} onChange={handleChange} required placeholder="https://..." />
          </div>
          <div className="col-md-6">
            <label htmlFor="cuisines" className="form-label">Cuisines (comma-separated)</label>
            <input id="cuisines" name="cuisines" className="form-control" value={form.cuisines} onChange={handleChange} required placeholder="South Indian, Tiffins" />
          </div>
          <div className="col-md-6">
            <label htmlFor="rating" className="form-label">Rating (0 to 5)</label>
            <input id="rating" name="rating" type="number" className="form-control" value={form.rating} onChange={handleChange} required min="0" max="5" step="0.1" />
          </div>
          <div className="col-md-6">
            <label htmlFor="deliveryTime" className="form-label">Delivery time</label>
            <input id="deliveryTime" name="deliveryTime" className="form-control" value={form.deliveryTime} onChange={handleChange} required placeholder="30-35 mins" />
          </div>
          <div className="col-md-6">
            <label htmlFor="costForTwo" className="form-label">Cost for two (₹)</label>
            <input id="costForTwo" name="costForTwo" type="number" className="form-control" value={form.costForTwo} onChange={handleChange} required min="0" />
          </div>
          <div className="col-12">
            <label htmlFor="address" className="form-label">Address</label>
            <input id="address" name="address" className="form-control" value={form.address} onChange={handleChange} required />
          </div>
          <div className="col-md-6">
            <label htmlFor="serviceablePincodes" className="form-label">Serviceable pincodes (comma-separated)</label>
            <input id="serviceablePincodes" name="serviceablePincodes" className="form-control" value={form.serviceablePincodes} onChange={handleChange} required placeholder="500034, 500033" />
          </div>
          <div className="col-md-6 d-flex align-items-end pb-2">
            <div className="form-check">
              <input id="pureVeg" name="pureVeg" type="checkbox" className="form-check-input" checked={form.pureVeg} onChange={handleChange} />
              <label htmlFor="pureVeg" className="form-check-label">Pure vegetarian restaurant</label>
            </div>
          </div>
          <div className="col-md-4">
            <label htmlFor="deliveryFee" className="form-label">Delivery fee (₹)</label>
            <input id="deliveryFee" name="deliveryFee" type="number" className="form-control" value={form.deliveryFee} onChange={handleChange} required min="0" />
          </div>
          <div className="col-md-4">
            <label htmlFor="freeDeliveryAbove" className="form-label">Free delivery above (₹)</label>
            <input id="freeDeliveryAbove" name="freeDeliveryAbove" type="number" className="form-control" value={form.freeDeliveryAbove} onChange={handleChange} required min="0" />
          </div>
          <div className="col-md-4">
            <label htmlFor="minOrder" className="form-label">Minimum order (₹)</label>
            <input id="minOrder" name="minOrder" type="number" className="form-control" value={form.minOrder} onChange={handleChange} required min="0" />
          </div>
        </div>
        <div className="d-flex gap-2 mt-4">
          <button className="btn btn-brand px-4" type="submit" disabled={saving}>
            {saving ? "Saving..." : "Add restaurant"}
          </button>
          <button className="btn btn-light border px-4" type="button" onClick={() => navigate("/admin")}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export default AddRestaurant;
