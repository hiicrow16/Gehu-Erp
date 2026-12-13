/* Sample photos for the built-in store products (files and credits in img/store/).
   A sample shows only while a product has no photo of its own: upload one in Admin > Store Manager
   and it replaces the sample, and the "Sample photo" tag goes away. */
(function () {
  var have = " uni-blazer uni-tie uni-shirt uni-id st-notebook st-fileset st-calc st-geo pen-blue pen-gel pen-highlight bk-firstyear bk-labmanual bk-referenceguide cl-hoodie cl-tshirt cl-cap uni-belt st-graph st-sticky st-stapler st-scissors pen-pencils pen-marker ac-backpack ac-bottle ac-mug ac-usb ac-earphones ac-umbrella ";
  window.gehuSamplePhoto = function (id) { return id && have.indexOf(" " + id + " ") >= 0 ? "img/store/" + id + ".jpg" : ""; };
})();
