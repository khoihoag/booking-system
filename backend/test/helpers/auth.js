// Import các dependency thật mà hàm signup() bên trong authService gọi tới.
// Ta cần import chúng ở đây để dùng Jest can thiệp (spy/mock) và theo dõi hành vi của chúng.
const bcrypt = require("bcryptjs");
const userRepository = require("../../repositories/userRepository");
const { signToken } = require("../../utils/jwt");
const {
  MOCK_CREATED_USER,
  MOCK_JWT_TOKEN,
} = require("../fixtures/auth.fixture");

/**
 * 1. HÀM SETUP (CHUẨN BỊ MÔI TRƯỜNG GIẢ LẬP)
 * Mục đích: Chặn các lời gọi ra bên ngoài (mã hóa nặng, ghi vào DB thật, tạo token thật)
 * và ép chúng trả về kết quả giả định ngay lập tức để Unit Test chạy nhanh và độc lập.
 */
const setupSuccessfulSignupMocks = (
  hashedPassword = "$2b$12$hashedPasswordExampleString",
  createdUser = MOCK_CREATED_USER,
  token = MOCK_JWT_TOKEN,
) => {
  // Theo dõi hàm bcrypt.hash: Không cho chạy thuật toán hash thật (vốn tốn ~300ms/lần),
  // mà ép nó trả về ngay một Promise chứa chuỗi hashedPassword giả.
  jest.spyOn(bcrypt, "hash").mockResolvedValue(hashedPassword);

  // Theo dõi hàm userRepository.create: Không kết nối tới MySQL thật để INSERT dữ liệu,
  // mà giả lập như DB đã lưu thành công và trả về object createdUser.
  jest.spyOn(userRepository, "create").mockResolvedValue(createdUser);

  // signToken đã được mock bằng jest.mock() ở file test (vì là hàm đồng bộ),
  // dòng này ép nó trả về chuỗi token giả thay vì ký JWT thật.
  signToken.mockReturnValue(token);
};

/**
 * 2. HÀM ASSERT SIDE-EFFECTS (KIỂM TRA TÁC DỤNG PHỤ KHI THÀNH CÔNG)
 * Mục đích: Đảm bảo hàm signup() không chỉ trả về đúng kết quả cuối cùng,
 * mà còn thực hiện đúng các bước trung gian bên trong (hash đúng rounds, xóa passwordConfirm...).
 */
const assertSuccessfulSignupSideEffects = ({
  rawPassword,
  hashedPassword,
  userId,
}) => {
  // Kiểm tra bcrypt.hash phải được gọi đúng 1 lần, với mật khẩu gốc và saltRounds = 12
  expect(bcrypt.hash).toHaveBeenCalledTimes(1);
  expect(bcrypt.hash).toHaveBeenCalledWith(rawPassword, 12);

  // Kiểm tra userRepository.create phải được gọi đúng 1 lần
  expect(userRepository.create).toHaveBeenCalledTimes(1);

  // Lấy ra tham số đầu tiên (object payload) mà signup() đã truyền vào userRepository.create(...)
  // Cú pháp: .mock.calls[lần_gọi_thứ_0][tham_số_thứ_0]
  const createPayload = userRepository.create.mock.calls[0][0];

  // Đảm bảo mật khẩu gửi xuống tầng Repository lưu DB là mật khẩu ĐÃ HASH, không phải plain-text
  expect(createPayload.password).toBe(hashedPassword);

  // Đảm bảo trường passwordConfirm đã được gán undefined trước khi gửi xuống DB
  expect(createPayload.passwordConfirm).toBeUndefined();

  // Kiểm tra hàm tạo JWT phải được gọi đúng 1 lần với ID của user vừa được tạo
  expect(signToken).toHaveBeenCalledTimes(1);
  expect(signToken).toHaveBeenCalledWith(userId);
};

/**
 * 3. HÀM ASSERT EARLY-RETURN / FAIL-FAST (KIỂM TRA KHI LỖI VALIDATION)
 * Mục đích: Khi đầu vào sai (mật khẩu không khớp hoặc quá ngắn), hàm phải ném lỗi ngay lập tức,
 * tuyệt đối không được tốn tài nguyên hash mật khẩu hay ghi nhầm dữ liệu rác vào DB.
 */
const assertNoExternalCallsMade = () => {
  expect(bcrypt.hash).not.toHaveBeenCalled();
  expect(userRepository.create).not.toHaveBeenCalled();
  expect(signToken).not.toHaveBeenCalled();
};

module.exports = {
  setupSuccessfulSignupMocks,
  assertSuccessfulSignupSideEffects,
  assertNoExternalCallsMade,
};
