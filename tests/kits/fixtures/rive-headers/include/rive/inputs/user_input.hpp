// Trimmed from rive-runtime d729d2a3 include/rive/inputs/user_input.hpp.
namespace rive
{
class UserInput : public UserInputBase
{
public:
  // Not a Component, but the artboard's object list owns it.
  bool claimsArtboardSlot(ImportStack& importStack) const override
  {
    return true;
  }
};
} // namespace rive
